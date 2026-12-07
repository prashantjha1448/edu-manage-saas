import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';

const TenantContext = createContext(null);

export function applySchoolTheme(site) {
  const root = document.documentElement;
  if (site?.primary_color) {
    root.style.setProperty('--brand-primary', site.primary_color);
  } else {
    root.style.setProperty('--brand-primary', '#111111');
  }
  if (site?.accent_color) {
    root.style.setProperty('--brand-accent', site.accent_color);
  } else {
    root.style.setProperty('--brand-accent', '#0071e3');
  }
  if (site?.name) {
    document.title = `${site.name} — School Portal`;
  } else {
    document.title = 'SchoolHub — School Portal';
  }
}

export function TenantProvider({ children }) {
  const [activeSite, setActiveSite] = useState(null);
  const [resolvingSite, setResolvingSite] = useState(false);

  const resolveSchool = useCallback(async ({ slug, code, domain } = {}) => {
    setResolvingSite(true);
    try {
      const params = new URLSearchParams();
      if (domain) params.set('domain', domain);
      if (slug) params.set('slug', slug);
      if (code) params.set('code', code);
      const res = await apiRequest(`/schools/resolve?${params.toString()}`);
      const site = res?.data || null;
      setActiveSite(site);
      applySchoolTheme(site);
      return site;
    } catch {
      setActiveSite(null);
      applySchoolTheme(null);
      return null;
    } finally {
      setResolvingSite(false);
    }
  }, []);

  const clearActiveSite = useCallback(() => {
    setActiveSite(null);
    applySchoolTheme(null);
  }, []);

  useEffect(() => {
    const host = window.location.hostname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const qSchool = params.get('school');
    if (qSchool) {
      resolveSchool({ slug: qSchool });
    } else if (host && host !== 'localhost' && host !== '127.0.0.1') {
      resolveSchool({ domain: host });
    } else {
      applySchoolTheme(null);
    }
  }, [resolveSchool]);

  return (
    <TenantContext.Provider
      value={{
        activeSite,
        setActiveSite: (site) => {
          setActiveSite(site);
          applySchoolTheme(site);
        },
        resolvingSite,
        resolveSchool,
        clearActiveSite,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used inside TenantProvider');
  return ctx;
}
