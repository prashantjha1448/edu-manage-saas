import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { TenantProvider, useTenant } from './context/TenantContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';

const PortalPage = lazy(() => import('./pages/PortalPage.jsx'));
const SchoolLandingPage = lazy(() => import('./pages/SchoolLandingPage.jsx'));
const SchoolLoginPage = lazy(() => import('./pages/SchoolLoginPage.jsx'));
const AdminInvitePage = lazy(() => import('./pages/AdminInvitePage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage.jsx'));

function HomeSwitch() {
  const { activeSite } = useTenant();
  if (activeSite) {
    return <SchoolLandingPage />;
  }
  return <SchoolLoginPage />;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter>
          <TenantProvider>
            <AuthProvider>
          <Suspense
            fallback={
              <main className="container" style={{ paddingBlock: '3rem' }}>
                <p>Loading...</p>
              </main>
            }
          >
            <Routes>
              <Route path="/" element={<HomeSwitch />} />
              <Route path="/s/:slug" element={<SchoolLandingPage />} />
              <Route path="/s/:slug/login" element={<SchoolLoginPage />} />
              <Route path="/login" element={<SchoolLoginPage />} />
              <Route path="/admin-invite/:token" element={<AdminInvitePage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/portal" element={<PortalPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
            </AuthProvider>
          </TenantProvider>
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}
