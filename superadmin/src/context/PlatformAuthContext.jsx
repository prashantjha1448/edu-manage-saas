import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  platformRequest,
  setPlatformAccessToken,
  setPlatformUnauthorizedHandler,
} from '../api/platformClient.js';

const PlatformAuthContext = createContext(null);

export function PlatformAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [devBypassNotice, setDevBypassNotice] = useState(false);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    setPlatformAccessToken(null);
    setAdmin(null);
    setDevBypassNotice(false);
  }, []);

  const hydrate = useCallback(async () => {
    setLoading(true);
    try {
      const refreshRes = await platformRequest(
        '/platform/auth/refresh',
        { method: 'POST' },
        { skipAuthRefresh: true }
      );
      const token = refreshRes?.data?.accessToken;
      if (!token) {
        clearSession();
        return;
      }
      setPlatformAccessToken(token);
      const meRes = await platformRequest('/platform/auth/me');
      setAdmin(meRes?.data || null);
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    setPlatformUnauthorizedHandler(() => clearSession);
    hydrate();
  }, [clearSession, hydrate]);

  const startLogin = useCallback(async ({ email, password }) => {
    const res = await platformRequest(
      '/platform/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      },
      { skipAuthRefresh: true }
    );
    const data = res?.data;

    // Non-production dev bypass only (backend blocks this unconditionally in production)
    if (data?.requires2fa === false && data?.accessToken) {
      setPlatformAccessToken(data.accessToken);
      setAdmin(data.platformAdmin);
      setDevBypassNotice(Boolean(data.devBypass));
      return { completed: true, devBypass: Boolean(data.devBypass) };
    }

    return {
      completed: false,
      requires2fa: true,
      setupRequired: Boolean(data?.setupRequired),
      mfaToken: data?.mfaToken,
      otpauthUri: data?.otpauthUri || null,
    };
  }, []);

  const verify2fa = useCallback(async ({ mfaToken, totpCode }) => {
    const res = await platformRequest(
      '/platform/auth/verify-2fa',
      {
        method: 'POST',
        body: JSON.stringify({ mfaToken, totpCode: totpCode.trim() }),
      },
      { skipAuthRefresh: true }
    );
    const data = res?.data;
    setPlatformAccessToken(data.accessToken);
    setAdmin(data.platformAdmin);
    setDevBypassNotice(false);
    return data;
  }, []);

  const logout = useCallback(async () => {
    await platformRequest('/platform/auth/logout', { method: 'POST' }).catch(() => {});
    clearSession();
  }, [clearSession]);

  return (
    <PlatformAuthContext.Provider
      value={{
        admin,
        loading,
        isAuthenticated: Boolean(admin),
        devBypassNotice,
        startLogin,
        verify2fa,
        logout,
      }}
    >
      {children}
    </PlatformAuthContext.Provider>
  );
}

export function usePlatformAuth() {
  const ctx = useContext(PlatformAuthContext);
  if (!ctx) {
    throw new Error('usePlatformAuth must be used inside PlatformAuthProvider');
  }
  return ctx;
}
