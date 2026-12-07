import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import {
  API_BASE,
  clearPlatformSession,
  setPlatformAccessToken,
  setPlatformSession,
} from './authSlice.js';

const SKIP_REAUTH_URLS = new Set([
  '/platform/auth/login',
  '/platform/auth/verify-2fa',
  '/platform/auth/refresh',
]);

export function formatApiError(err, fallback = 'Request failed.') {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  const payload = err.data;
  if (payload) {
    const detail = payload?.errors?.map((e) => `${e.field}: ${e.message}`).join(' • ');
    if (detail) return `${payload.message || fallback}: ${detail}`;
    if (payload.message) return payload.message;
  }
  return err.error || err.message || fallback;
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE,
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    const token = getState().auth?.accessToken;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  },
});

const baseQueryWithReauth = async (args, api, extraOptions) => {
  let result = await rawBaseQuery(args, api, extraOptions);
  const reqUrl = typeof args === 'string' ? args : args?.url || '';

  if (result.error?.status === 401 && !SKIP_REAUTH_URLS.has(reqUrl)) {
    const refreshResult = await rawBaseQuery(
      { url: '/platform/auth/refresh', method: 'POST' },
      api,
      extraOptions,
    );
    const nextToken = refreshResult.data?.data?.accessToken;
    if (nextToken) {
      api.dispatch(setPlatformAccessToken(nextToken));
      result = await rawBaseQuery(args, api, extraOptions);
    } else {
      api.dispatch(clearPlatformSession());
    }
  }

  return result;
};

export const platformApi = createApi({
  reducerPath: 'platformApi',
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'Analytics',
    'Plans',
    'Modules',
    'RenewalReminders',
    'Schools',
    'SchoolDetails',
    'SchoolAuditLogs',
    'AdminGovernance',
    'Leads',
    'ApplicationDetails',
    'PlatformAdmins',
    'PlatformStaff',
    'Purchases',
    'Tickets',
    'TicketMessages',
    'Announcements',
    'SecurityAudit',
    'PlatformSettings',
    'Usage',
    'Errors',
    'SupportLogs',
  ],
  endpoints: (builder) => ({
    loginPlatform: builder.mutation({
      query: ({ email, password }) => ({
        url: '/platform/auth/login',
        method: 'POST',
        body: { email: email.trim(), password },
      }),
      transformResponse: (res) => res?.data,
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          if (data?.requires2fa === false && data?.accessToken) {
            dispatch(
              setPlatformSession({
                admin: data.platformAdmin,
                accessToken: data.accessToken,
                devBypassNotice: Boolean(data.devBypass),
              }),
            );
          }
        } catch {
          // Handled cleanly by component error banner
        }
      },
    }),

    sendPlatformEmailOtp: builder.mutation({
      query: ({ mfaToken }) => ({
        url: '/platform/auth/email-otp',
        method: 'POST',
        body: { mfaToken },
      }),
      transformResponse: (res) => res?.data,
    }),

    verifyPlatform2fa: builder.mutation({
      query: ({ mfaToken, totpCode, emailOtp }) => ({
        url: '/platform/auth/verify-2fa',
        method: 'POST',
        body: {
          mfaToken,
          ...(totpCode ? { totpCode: totpCode.trim() } : {}),
          ...(emailOtp ? { emailOtp: emailOtp.trim() } : {}),
        },
      }),
      transformResponse: (res) => res?.data,
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            setPlatformSession({
              admin: data.platformAdmin,
              accessToken: data.accessToken,
              devBypassNotice: false,
            }),
          );
        } catch {
          // Handled cleanly by component error banner
        }
      },
    }),

    logoutPlatform: builder.mutation({
      query: () => ({ url: '/platform/auth/logout', method: 'POST' }),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
        } finally {
          dispatch(clearPlatformSession());
          dispatch(platformApi.util.resetApiState());
        }
      },
    }),

    getAnalyticsOverview: builder.query({
      query: () => '/platform/analytics/overview',
      transformResponse: (res) => res?.data,
      providesTags: ['Analytics'],
    }),

    globalSearch: builder.query({
      query: ({ q, page = 1, limit = 6 }) =>
        `/platform/search?q=${encodeURIComponent(q)}&page=${page}&limit=${limit}`,
      transformResponse: (res) => res?.data,
    }),

    getNotificationsFeed: builder.query({
      query: () => '/platform/notifications',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Analytics', 'Tickets', 'Leads', 'Schools', 'Errors'],
    }),

    getPlans: builder.query({
      query: () => '/platform/plans',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Plans'],
    }),

    getSchools: builder.query({
      query: () => '/platform/schools',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Schools'],
    }),

    getSchoolDetails: builder.query({
      query: (schoolId) => `/platform/schools/${schoolId}/details`,
      transformResponse: (res) => res?.data,
      providesTags: ['SchoolDetails'],
    }),

    updateSchoolProfile: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'SchoolDetails', 'SchoolAuditLogs', 'Analytics'],
    }),

    getSchoolAuditLogs: builder.query({
      query: (schoolId) => `/platform/schools/${schoolId}/audit-logs`,
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['SchoolAuditLogs'],
    }),

    exportSchoolData: builder.query({
      query: (schoolId) => `/platform/schools/${schoolId}/export`,
      transformResponse: (res) => res?.data,
    }),

    createSchool: builder.mutation({
      query: (body) => ({ url: '/platform/schools', method: 'POST', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'Analytics'],
    }),

    updateAccountManager: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/account-manager`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'SchoolDetails', 'SchoolAuditLogs'],
    }),

    createSchoolAdmin: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/admins`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'SchoolDetails', 'SchoolAuditLogs', 'AdminGovernance', 'Analytics'],
    }),

    getSchoolAdminGovernance: builder.query({
      query: (schoolId) => `/platform/schools/${schoolId}/admins/governance`,
      transformResponse: (res) => res?.data,
      providesTags: ['AdminGovernance'],
    }),

    revokeSchoolAdminInvite: builder.mutation({
      query: ({ schoolId, invitationId, reason }) => ({
        url: `/platform/schools/${schoolId}/admins/invites/${invitationId}`,
        method: 'DELETE',
        body: reason ? { reason } : {},
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['AdminGovernance', 'SchoolDetails', 'SchoolAuditLogs'],
    }),

    transferPrimaryAdmin: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/admins/transfer-primary`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['AdminGovernance', 'Schools', 'SchoolDetails', 'SchoolAuditLogs'],
    }),

    recoverSchoolAdmin2fa: builder.mutation({
      query: ({ schoolId, userId, ...body }) => ({
        url: `/platform/schools/${schoolId}/admins/${userId}/recover-2fa`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['AdminGovernance', 'SchoolDetails', 'SchoolAuditLogs'],
    }),

    updateLicense: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/license`,
        method: 'PUT',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'SchoolDetails', 'SchoolAuditLogs', 'Usage', 'Analytics'],
    }),

    patchLicenseStatus: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/license/status`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'SchoolDetails', 'SchoolAuditLogs', 'Usage', 'Analytics'],
    }),

    getPurchases: builder.query({
      query: ({ schoolId = '', paymentMode = '', paymentStatus = '' } = {}) => {
        const params = new URLSearchParams();
        if (schoolId) params.set('schoolId', schoolId);
        if (paymentMode) params.set('paymentMode', paymentMode);
        if (paymentStatus) params.set('paymentStatus', paymentStatus);
        params.set('limit', '100');
        return `/platform/purchases?${params.toString()}`;
      },
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Purchases'],
    }),

    recordPurchase: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/purchases`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Purchases', 'Schools', 'SchoolDetails', 'Analytics'],
    }),

    getTickets: builder.query({
      query: ({ schoolId = '', status = '', priority = '' } = {}) => {
        const params = new URLSearchParams();
        if (schoolId) params.set('schoolId', schoolId);
        if (status) params.set('status', status);
        if (priority) params.set('priority', priority);
        params.set('limit', '100');
        return `/platform/tickets?${params.toString()}`;
      },
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Tickets'],
    }),

    createTicket: builder.mutation({
      query: (body) => ({ url: '/platform/tickets', method: 'POST', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Tickets', 'Schools', 'SchoolDetails', 'Analytics'],
    }),

    updateTicket: builder.mutation({
      query: ({ ticketId, ...body }) => ({
        url: `/platform/tickets/${ticketId}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Tickets', 'Schools', 'SchoolDetails', 'Analytics'],
    }),

    getLeads: builder.query({
      query: (arg = '') => {
        const opts = typeof arg === 'string' ? { status: arg } : arg || {};
        const params = new URLSearchParams();
        if (opts.status) params.set('status', opts.status);
        if (opts.verificationStatus) params.set('verificationStatus', opts.verificationStatus);
        if (opts.search) params.set('search', opts.search);
        const qs = params.toString();
        return qs ? `/platform/inquiries?${qs}` : '/platform/inquiries';
      },
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Leads'],
    }),

    getPlatformAdmins: builder.query({
      query: () => '/platform/admins',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['PlatformAdmins'],
    }),

    createApplication: builder.mutation({
      query: (body) => ({ url: '/platform/applications', method: 'POST', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Leads', 'Analytics'],
    }),

    getApplicationDetails: builder.query({
      query: (inquiryId) => `/platform/applications/${inquiryId}`,
      transformResponse: (res) => res?.data,
      providesTags: ['ApplicationDetails'],
    }),

    updateApplication: builder.mutation({
      query: ({ inquiryId, ...body }) => ({
        url: `/platform/applications/${inquiryId}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['ApplicationDetails', 'Leads'],
    }),

    updateVerificationCheck: builder.mutation({
      query: ({ inquiryId, checkType, ...body }) => ({
        url: `/platform/applications/${inquiryId}/verification-checks/${checkType}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['ApplicationDetails', 'Leads'],
    }),

    updateSchoolVerificationCheck: builder.mutation({
      query: ({ schoolId, checkType, ...body }) => ({
        url: `/platform/schools/${schoolId}/verification-checks/${checkType}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['SchoolDetails', 'SchoolAuditLogs', 'ApplicationDetails'],
    }),

    transitionVerificationStatus: builder.mutation({
      query: ({ inquiryId, ...body }) => ({
        url: `/platform/applications/${inquiryId}/verification-status`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['ApplicationDetails', 'Leads', 'Analytics'],
    }),

    reviewPrivateDocument: builder.mutation({
      query: ({ documentId, ...body }) => ({
        url: `/platform/documents/${documentId}/review`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['ApplicationDetails', 'SchoolDetails', 'SchoolAuditLogs', 'Leads'],
    }),

    getDocumentSignedUrl: builder.query({
      query: (documentId) => `/platform/documents/${documentId}/signed-url`,
      transformResponse: (res) => res?.data,
    }),

    completeApplication: builder.mutation({
      query: ({ inquiryId, ...body }) => ({
        url: `/platform/applications/${inquiryId}/complete`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['ApplicationDetails', 'Leads', 'Schools', 'Analytics'],
    }),

    updateLeadStatus: builder.mutation({
      query: ({ inquiryId, status, reviewNotes }) => ({
        url: `/platform/inquiries/${inquiryId}/status`,
        method: 'PATCH',
        body: reviewNotes ? { status, reviewNotes } : { status },
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Leads'],
    }),

    provisionLead: builder.mutation({
      query: ({ inquiryId, ...body }) => ({
        url: `/platform/inquiries/${inquiryId}/provision`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Leads', 'Schools', 'Analytics'],
    }),

    getSchoolUsage: builder.query({
      query: (schoolId) => `/platform/schools/${schoolId}/usage`,
      transformResponse: (res) => res?.data,
      providesTags: ['Usage'],
    }),

    captureUsageSnapshot: builder.mutation({
      query: (schoolId) => ({
        url: `/platform/schools/${schoolId}/usage/snapshot`,
        method: 'POST',
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Usage', 'SchoolDetails'],
    }),

    getPlatformErrors: builder.query({
      query: ({ schoolId = '', statusCode = '' } = {}) => {
        const params = new URLSearchParams();
        if (schoolId) params.set('schoolId', schoolId);
        if (statusCode) params.set('statusCode', statusCode);
        params.set('limit', '100');
        return `/platform/errors?${params.toString()}`;
      },
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Errors'],
    }),

    getSupportView: builder.query({
      query: ({ schoolId, reason }) => {
        const qs = new URLSearchParams({ reason: reason.trim() }).toString();
        return `/platform/schools/${schoolId}/support-view?${qs}`;
      },
      transformResponse: (res) => res?.data,
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(platformApi.util.invalidateTags(['SupportLogs']));
        } catch {
          // Failed audit inspection should not invalidate logs
        }
      },
    }),

    getSupportLogs: builder.query({
      query: (schoolId = '') =>
        schoolId ? `/platform/support-logs?schoolId=${encodeURIComponent(schoolId)}` : '/platform/support-logs',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['SupportLogs'],
    }),

    createPlan: builder.mutation({
      query: (body) => ({ url: '/platform/plans', method: 'POST', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Plans', 'Analytics'],
    }),

    updatePlan: builder.mutation({
      query: ({ planId, ...body }) => ({
        url: `/platform/plans/${planId}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Plans', 'Schools', 'SchoolDetails'],
    }),

    getModules: builder.query({
      query: () => '/platform/modules',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Modules'],
    }),

    upsertModule: builder.mutation({
      query: (body) => ({ url: '/platform/modules', method: 'PUT', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Modules', 'Plans', 'SchoolDetails'],
    }),

    overrideSchoolModule: builder.mutation({
      query: ({ schoolId, moduleCode, ...body }) => ({
        url: `/platform/schools/${schoolId}/modules/${moduleCode}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'SchoolDetails', 'SchoolAuditLogs'],
    }),

    applyLicenseLifecycle: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/license/lifecycle`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'SchoolDetails', 'SchoolAuditLogs', 'RenewalReminders', 'Analytics'],
    }),

    getSchoolLicenseHistory: builder.query({
      query: (schoolId) => `/platform/schools/${schoolId}/license/history`,
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['SchoolDetails'],
    }),

    getRenewalReminders: builder.query({
      query: () => '/platform/licenses/reminders',
      transformResponse: (res) => res?.data || { due: [], logs: [] },
      providesTags: ['RenewalReminders'],
    }),

    dispatchRenewalReminders: builder.mutation({
      query: () => ({ url: '/platform/licenses/reminders/dispatch', method: 'POST' }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['RenewalReminders'],
    }),

    getPurchaseInvoice: builder.query({
      query: (purchaseId) => `/platform/purchases/${purchaseId}/invoice`,
      transformResponse: (res) => res?.data,
    }),

    issuePurchaseRefund: builder.mutation({
      query: ({ purchaseId, ...body }) => ({
        url: `/platform/purchases/${purchaseId}/refund`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Purchases', 'Schools', 'SchoolDetails', 'Analytics', 'SecurityAudit'],
    }),

    getTicketMessages: builder.query({
      query: (ticketId) => `/platform/tickets/${ticketId}/messages`,
      transformResponse: (res) => res?.data || { ticket: null, messages: [] },
      providesTags: (_res, _err, ticketId) => [{ type: 'TicketMessages', id: ticketId }],
    }),

    addTicketMessage: builder.mutation({
      query: ({ ticketId, ...body }) => ({
        url: `/platform/tickets/${ticketId}/messages`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: (_res, _err, { ticketId }) => [
        { type: 'TicketMessages', id: ticketId },
        'Tickets',
      ],
    }),

    getAnnouncements: builder.query({
      query: () => '/platform/announcements',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Announcements'],
    }),

    createAnnouncement: builder.mutation({
      query: (body) => ({ url: '/platform/announcements', method: 'POST', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Announcements', 'SecurityAudit'],
    }),

    updateAnnouncement: builder.mutation({
      query: ({ announcementId, ...body }) => ({
        url: `/platform/announcements/${announcementId}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Announcements', 'SecurityAudit'],
    }),

    getPlatformStaff: builder.query({
      query: () => '/platform/staff',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['PlatformStaff'],
    }),

    createPlatformStaff: builder.mutation({
      query: (body) => ({ url: '/platform/staff', method: 'POST', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['PlatformStaff', 'PlatformAdmins', 'SecurityAudit'],
    }),

    updatePlatformStaff: builder.mutation({
      query: ({ adminId, ...body }) => ({
        url: `/platform/staff/${adminId}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['PlatformStaff', 'PlatformAdmins', 'SecurityAudit'],
    }),

    resetPlatformStaff2fa: builder.mutation({
      query: ({ adminId, ...body }) => ({
        url: `/platform/staff/${adminId}/reset-2fa`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['PlatformStaff', 'SecurityAudit'],
    }),

    getSecurityOverview: builder.query({
      query: ({ schoolId = '', action = '', limit = 50 } = {}) => {
        const params = new URLSearchParams();
        if (schoolId) params.set('schoolId', String(schoolId));
        if (action) params.set('action', String(action));
        params.set('limit', String(limit));
        return `/platform/security/overview?${params.toString()}`;
      },
      transformResponse: (res) => res?.data,
      providesTags: ['SecurityAudit'],
    }),

    getPlatformSettings: builder.query({
      query: () => '/platform/settings',
      transformResponse: (res) => res?.data,
      providesTags: ['PlatformSettings'],
    }),

    updatePlatformSettings: builder.mutation({
      query: (body) => ({ url: '/platform/settings', method: 'PUT', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['PlatformSettings', 'SecurityAudit'],
    }),
  }),
});

export const {
  useLoginPlatformMutation,
  useSendPlatformEmailOtpMutation,
  useVerifyPlatform2faMutation,
  useLogoutPlatformMutation,
  useGetAnalyticsOverviewQuery,
  useGlobalSearchQuery,
  useGetNotificationsFeedQuery,
  useGetPlansQuery,
  useGetSchoolsQuery,
  useGetSchoolDetailsQuery,
  useUpdateSchoolProfileMutation,
  useGetSchoolAuditLogsQuery,
  useLazyExportSchoolDataQuery,
  useCreateSchoolMutation,
  useUpdateAccountManagerMutation,
  useCreateSchoolAdminMutation,
  useGetSchoolAdminGovernanceQuery,
  useRevokeSchoolAdminInviteMutation,
  useTransferPrimaryAdminMutation,
  useRecoverSchoolAdmin2faMutation,
  useUpdateLicenseMutation,
  usePatchLicenseStatusMutation,
  useGetPurchasesQuery,
  useRecordPurchaseMutation,
  useGetTicketsQuery,
  useCreateTicketMutation,
  useUpdateTicketMutation,
  useGetLeadsQuery,
  useGetPlatformAdminsQuery,
  useCreateApplicationMutation,
  useGetApplicationDetailsQuery,
  useUpdateApplicationMutation,
  useUpdateVerificationCheckMutation,
  useUpdateSchoolVerificationCheckMutation,
  useTransitionVerificationStatusMutation,
  useReviewPrivateDocumentMutation,
  useLazyGetDocumentSignedUrlQuery,
  useCompleteApplicationMutation,
  useUpdateLeadStatusMutation,
  useProvisionLeadMutation,
  useGetSchoolUsageQuery,
  useCaptureUsageSnapshotMutation,
  useGetPlatformErrorsQuery,
  useLazyGetSupportViewQuery,
  useGetSupportLogsQuery,
  useCreatePlanMutation,
  useUpdatePlanMutation,
  useGetModulesQuery,
  useUpsertModuleMutation,
  useOverrideSchoolModuleMutation,
  useApplyLicenseLifecycleMutation,
  useGetSchoolLicenseHistoryQuery,
  useGetRenewalRemindersQuery,
  useDispatchRenewalRemindersMutation,
  useLazyGetPurchaseInvoiceQuery,
  useIssuePurchaseRefundMutation,
  useGetTicketMessagesQuery,
  useAddTicketMessageMutation,
  useGetAnnouncementsQuery,
  useCreateAnnouncementMutation,
  useUpdateAnnouncementMutation,
  useGetPlatformStaffQuery,
  useCreatePlatformStaffMutation,
  useUpdatePlatformStaffMutation,
  useResetPlatformStaff2faMutation,
  useGetSecurityOverviewQuery,
  useGetPlatformSettingsQuery,
  useUpdatePlatformSettingsMutation,
} = platformApi;

export async function uploadPrivateDocumentWithAuth({
  accessToken,
  inquiryId,
  schoolId,
  documentType,
  file,
}) {
  const sigRes = await fetch(`${API_BASE}/platform/documents/upload-signature`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({
      ...(inquiryId ? { inquiryId: Number(inquiryId) } : {}),
      ...(schoolId ? { schoolId: Number(schoolId) } : {}),
      documentType,
    }),
  });
  const sigJson = await sigRes.json().catch(() => ({}));
  if (!sigRes.ok) {
    throw new Error(sigJson?.message || 'Failed to initialize private upload');
  }
  const sigData = sigJson.data;

  if (sigData.mode === 'cloudinary_private') {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('api_key', sigData.apiKey);
    fd.append('timestamp', String(sigData.timestamp));
    fd.append('folder', sigData.folder);
    fd.append('type', sigData.type || 'authenticated');
    fd.append('signature', sigData.signature);

    const cloudRes = await fetch(sigData.uploadUrl, { method: 'POST', body: fd });
    const cloudJson = await cloudRes.json().catch(() => ({}));
    if (!cloudRes.ok || !cloudJson.public_id) {
      throw new Error(cloudJson?.error?.message || 'Cloud private upload failed');
    }

    const regRes = await fetch(`${API_BASE}/platform/documents/register`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({
        ...(inquiryId ? { inquiryId: Number(inquiryId) } : {}),
        ...(schoolId ? { schoolId: Number(schoolId) } : {}),
        documentType,
        storageKey: cloudJson.public_id,
        resourceType: cloudJson.resource_type || 'raw',
        originalFilename: file.name,
        mimeType: file.type || 'application/pdf',
        fileSizeBytes: cloudJson.bytes || file.size,
      }),
    });
    const regJson = await regRes.json().catch(() => ({}));
    if (!regRes.ok) {
      throw new Error(regJson?.message || 'Failed to register private document');
    }
    return regJson.data;
  }

  const qs = new URLSearchParams({
    ...(inquiryId ? { inquiryId: String(inquiryId) } : {}),
    ...(schoolId ? { schoolId: String(schoolId) } : {}),
    documentType,
    filename: file.name,
  }).toString();

  const uploadRes = await fetch(`${API_BASE}/platform/documents/upload?${qs}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': file.type || 'application/pdf',
      'X-Document-Filename': encodeURIComponent(file.name),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: file,
  });
  const uploadJson = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok) {
    throw new Error(uploadJson?.message || 'Private document upload failed');
  }
  return uploadJson.data;
}
