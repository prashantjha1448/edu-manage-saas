import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '') || '/api/v1';

export const hydratePlatformSession = createAsyncThunk(
  'auth/hydrateSession',
  async (_, { rejectWithValue }) => {
    const refreshRes = await fetch(`${API_BASE}/platform/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!refreshRes.ok) {
      return rejectWithValue(null);
    }
    const refreshJson = await refreshRes.json().catch(() => null);
    const accessToken = refreshJson?.data?.accessToken;
    if (!accessToken) {
      return rejectWithValue(null);
    }

    const meRes = await fetch(`${API_BASE}/platform/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: 'include',
    });
    if (!meRes.ok) {
      return rejectWithValue(null);
    }
    const meJson = await meRes.json().catch(() => null);
    return {
      accessToken,
      admin: meJson?.data || null,
    };
  },
);

const initialState = {
  admin: null,
  accessToken: null,
  devBypassNotice: false,
  loading: true,
  activeTab: 'overview',
  selectedSchoolId: '',
  detailSchoolId: '',
  schoolStatusFilter: '',
  systemSubTab: 'tickets',
  sidebarCollapsed: false,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setPlatformSession(state, action) {
      state.admin = action.payload.admin || null;
      state.accessToken = action.payload.accessToken || null;
      state.devBypassNotice = Boolean(action.payload.devBypassNotice);
      state.loading = false;
    },
    setPlatformAccessToken(state, action) {
      state.accessToken = action.payload || null;
    },
    clearPlatformSession(state) {
      state.admin = null;
      state.accessToken = null;
      state.devBypassNotice = false;
      state.loading = false;
      state.detailSchoolId = '';
      state.schoolStatusFilter = '';
    },
    setActiveTab(state, action) {
      state.activeTab = action.payload;
      if (action.payload === 'schools') {
        state.detailSchoolId = '';
      }
    },
    setSelectedSchoolId(state, action) {
      state.selectedSchoolId = action.payload ? String(action.payload) : '';
    },
    setDetailSchoolId(state, action) {
      state.detailSchoolId = action.payload ? String(action.payload) : '';
    },
    setSchoolStatusFilter(state, action) {
      state.schoolStatusFilter = action.payload || '';
    },
    setSystemSubTab(state, action) {
      state.systemSubTab = action.payload || 'tickets';
    },
    navigateToSchoolDetail(state, action) {
      const id = action.payload ? String(action.payload) : '';
      state.activeTab = 'schools';
      state.selectedSchoolId = id;
      state.detailSchoolId = id;
    },
    navigateToSchoolsFilter(state, action) {
      state.activeTab = 'schools';
      state.detailSchoolId = '';
      state.schoolStatusFilter = action.payload || '';
    },
    navigateToSystemTab(state, action) {
      const { subTab = 'tickets', schoolId = '' } = action.payload || {};
      state.activeTab = 'system';
      state.systemSubTab = subTab;
      if (schoolId) state.selectedSchoolId = String(schoolId);
    },
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydratePlatformSession.pending, (state) => {
        state.loading = true;
      })
      .addCase(hydratePlatformSession.fulfilled, (state, action) => {
        state.admin = action.payload.admin;
        state.accessToken = action.payload.accessToken;
        state.devBypassNotice = false;
        state.loading = false;
      })
      .addCase(hydratePlatformSession.rejected, (state) => {
        state.admin = null;
        state.accessToken = null;
        state.devBypassNotice = false;
        state.loading = false;
      });
  },
});

export const {
  setPlatformSession,
  setPlatformAccessToken,
  clearPlatformSession,
  setActiveTab,
  setSelectedSchoolId,
  setDetailSchoolId,
  setSchoolStatusFilter,
  setSystemSubTab,
  navigateToSchoolDetail,
  navigateToSchoolsFilter,
  navigateToSystemTab,
  toggleSidebar,
} = authSlice.actions;

export const selectPlatformAuth = (state) => state.auth;

export default authSlice.reducer;
export { API_BASE };
