import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAccessToken, setOnUnauthorized } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [roles, setRoles] = useState([]);
  const [activeSchoolId, setActiveSchoolId] = useState(null);
  const [activeRole, setActiveRole] = useState(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setRoles([]);
    setActiveSchoolId(null);
    setActiveRole(null);
  }, []);

  const hydrateSession = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/auth/refresh', { method: 'POST' }, { skipAuthRefresh: true });
      const token = res?.data?.accessToken;
      if (!token) {
        clearSession();
        return;
      }
      setAccessToken(token);
      const meRes = await apiRequest('/auth/me');
      const meData = meRes?.data;
      setUser(meData?.user || null);
      const serverRoles = meData?.roles || [];
      setRoles(serverRoles);
      if (serverRoles.length > 0) {
        setActiveSchoolId(serverRoles[0].school_id);
        setActiveRole(serverRoles[0].role);
      }
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    setOnUnauthorized(() => clearSession);
    hydrateSession();
  }, [clearSession, hydrateSession]);

  const finalizeSession = useCallback(async (data, expectedSchoolId) => {
    const serverRoles = data?.roles || [];

    // Strict school tenant isolation check when logging in from a specific school portal
    if (expectedSchoolId) {
      const matchingRoles = serverRoles.filter((r) => r.school_id === expectedSchoolId);
      if (matchingRoles.length === 0) {
        await apiRequest('/auth/logout', { method: 'POST' }).catch(() => {});
        setAccessToken(null);
        throw new Error(
          'Access denied: Your account is not registered with this school. Each school’s data is strictly isolated.'
        );
      }
      setAccessToken(data.accessToken);
      setUser(data.user);
      setRoles(serverRoles);
      setActiveSchoolId(expectedSchoolId);
      const preferred =
        matchingRoles.find((r) => r.role === 'admin') || matchingRoles[0];
      setActiveRole(preferred.role);
      return data;
    }

    setAccessToken(data.accessToken);
    setUser(data.user);
    setRoles(serverRoles);
    if (serverRoles.length > 0) {
      const preferred = serverRoles.find((r) => r.role === 'admin') || serverRoles[0];
      setActiveSchoolId(preferred.school_id);
      setActiveRole(preferred.role);
    }
    return data;
  }, []);

  const login = useCallback(
    async ({ identifier, password, schoolCode, expectedSchoolId }) => {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          ...(schoolCode ? { schoolCode: schoolCode.trim() } : {}),
        }),
      });

      const data = res?.data;
      if (data?.requires2fa) {
        return data;
      }

      return finalizeSession(data, expectedSchoolId);
    },
    [finalizeSession]
  );

  const requestAdminEmailOtp = useCallback(async ({ mfaToken }) => {
    const res = await apiRequest('/auth/admin/email-otp', {
      method: 'POST',
      body: JSON.stringify({ mfaToken }),
    });
    return res?.data;
  }, []);

  const verifyAdmin2fa = useCallback(
    async ({ mfaToken, totpCode, emailOtp, expectedSchoolId }) => {
      const res = await apiRequest('/auth/admin/verify-2fa', {
        method: 'POST',
        body: JSON.stringify({
          mfaToken,
          ...(totpCode ? { totpCode: totpCode.trim() } : {}),
          ...(emailOtp ? { emailOtp: emailOtp.trim() } : {}),
        }),
      });
      return finalizeSession(res?.data, expectedSchoolId);
    },
    [finalizeSession]
  );

  const completeInviteSession = useCallback(
    async (data) => finalizeSession(data, null),
    [finalizeSession]
  );

  const logout = useCallback(async () => {
    await apiRequest('/auth/logout', { method: 'POST' }).catch(() => {});
    clearSession();
  }, [clearSession]);

  const selectSchoolRole = useCallback(
    (schoolId, role) => {
      const verified = roles.find((r) => r.school_id === schoolId && r.role === role);
      if (!verified) {
        throw new Error('Unauthorized school/role selection');
      }
      setActiveSchoolId(verified.school_id);
      setActiveRole(verified.role);
    },
    [roles]
  );

  const activeSchoolRoles = roles.filter((r) => r.school_id === activeSchoolId);

  return (
    <AuthContext.Provider
      value={{
        user,
        roles,
        activeSchoolRoles,
        activeSchoolId,
        activeRole,
        loading,
        isAuthenticated: Boolean(user && activeSchoolId),
        login,
        requestAdminEmailOtp,
        verifyAdmin2fa,
        completeInviteSession,
        logout,
        selectSchoolRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
