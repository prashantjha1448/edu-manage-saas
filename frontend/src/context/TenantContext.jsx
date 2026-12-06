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
    root.style.setProperty('--brand-accent', '#fa5400');
  }
  if (site?.name) {
    document.title = `${site.name} — Official Website & Digital Portal`;
  } else {
    document.title = 'EduCampus India — Complete School Management & White-Label Website SaaS';
  }
}

export function TenantProvider({ children }) {
  const [directory, setDirectory] = useState([]);
  const [activeSite, setActiveSite] = useState(null);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [resolvingSite, setResolvingSite] = useState(false);

  const loadDirectory = useCallback(async () => {
    setLoadingDirectory(true);
    try {
      const res = await apiRequest('/schools/public');
      setDirectory(res?.data || []);
    } catch {
      setDirectory([]);
    } finally {
      setLoadingDirectory(false);
    }
  }, []);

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
    loadDirectory();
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
  }, [loadDirectory, resolveSchool]);

  return (
    <TenantContext.Provider
      value={{
        directory,
        activeSite,
        setActiveSite: (site) => {
          setActiveSite(site);
          applySchoolTheme(site);
        },
        loadingDirectory,
        resolvingSite,
        loadDirectory,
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
