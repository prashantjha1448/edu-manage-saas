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
  tagTypes: ['Plans', 'Schools', 'Leads', 'Usage', 'Errors', 'SupportLogs'],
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

    createSchool: builder.mutation({
      query: (body) => ({ url: '/platform/schools', method: 'POST', body }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools'],
    }),

    createSchoolAdmin: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/admins`,
        method: 'POST',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools'],
    }),

    updateLicense: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/license`,
        method: 'PUT',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'Usage'],
    }),

    patchLicenseStatus: builder.mutation({
      query: ({ schoolId, ...body }) => ({
        url: `/platform/schools/${schoolId}/license/status`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res) => res?.data,
      invalidatesTags: ['Schools', 'Usage'],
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
      invalidatesTags: ['Leads', 'Schools'],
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
      invalidatesTags: ['Usage'],
    }),

    getPlatformErrors: builder.query({
      query: ({ schoolId = '', statusCode = '' } = {}) => {
        const params = new URLSearchParams();
        if (schoolId) params.set('schoolId', schoolId);
        if (statusCode) params.set('statusCode', statusCode);
        params.set('limit', '50');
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
  useGetPlansQuery,
  useGetSchoolsQuery,
  useCreateSchoolMutation,
  useCreateSchoolAdminMutation,
  useUpdateLicenseMutation,
  usePatchLicenseStatusMutation,
  useGetLeadsQuery,
  useUpdateLeadStatusMutation,
  useProvisionLeadMutation,
  useGetSchoolUsageQuery,
  useCaptureUsageSnapshotMutation,
  useGetPlatformErrorsQuery,
  useLazyGetSupportViewQuery,
  useGetSupportLogsQuery,
} = platformApi;
