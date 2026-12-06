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
    'Schools',
    'SchoolDetails',
    'SchoolAuditLogs',
    'Leads',
    'Purchases',
    'Tickets',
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

    verifyPlatform2fa: builder.mutation({
      query: ({ mfaToken, totpCode }) => ({
        url: '/platform/auth/verify-2fa',
        method: 'POST',
        body: { mfaToken, totpCode: totpCode.trim() },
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
      invalidatesTags: ['Schools', 'SchoolDetails', 'SchoolAuditLogs', 'Analytics'],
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
      query: (status = '') =>
        status ? `/platform/inquiries?status=${encodeURIComponent(status)}` : '/platform/inquiries',
      transformResponse: (res) => (Array.isArray(res?.data) ? res.data : []),
      providesTags: ['Leads'],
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
  }),
});

export const {
  useLoginPlatformMutation,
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
  useUpdateLicenseMutation,
  usePatchLicenseStatusMutation,
  useGetPurchasesQuery,
  useRecordPurchaseMutation,
  useGetTicketsQuery,
  useCreateTicketMutation,
  useUpdateTicketMutation,
  useGetLeadsQuery,
  useUpdateLeadStatusMutation,
  useProvisionLeadMutation,
  useGetSchoolUsageQuery,
  useCaptureUsageSnapshotMutation,
  useGetPlatformErrorsQuery,
  useLazyGetSupportViewQuery,
  useGetSupportLogsQuery,
} = platformApi;
