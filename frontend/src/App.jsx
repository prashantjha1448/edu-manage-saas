import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { TenantProvider, useTenant } from './context/TenantContext.jsx';
import PlatformDirectoryPage from './pages/PlatformDirectoryPage.jsx';

const ContactSchoolPage = lazy(() => import('./pages/ContactSchoolPage.jsx'));
const PlatformOwnerPage = lazy(() => import('./pages/PlatformOwnerPage.jsx'));
const PortalPage = lazy(() => import('./pages/PortalPage.jsx'));
const SchoolLandingPage = lazy(() => import('./pages/SchoolLandingPage.jsx'));
const SchoolLoginPage = lazy(() => import('./pages/SchoolLoginPage.jsx'));

function HomeSwitch() {
  const { activeSite } = useTenant();
  if (activeSite) {
    return <SchoolLandingPage />;
  }
  return <PlatformDirectoryPage />;
}

export default function App() {
  return (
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
              <Route path="/contact" element={<ContactSchoolPage />} />
              <Route path="/platform-admin" element={<PlatformOwnerPage />} />
              <Route path="/s/:slug" element={<SchoolLandingPage />} />
              <Route path="/s/:slug/login" element={<SchoolLoginPage />} />
              <Route path="/login" element={<SchoolLoginPage />} />
              <Route path="/portal" element={<PortalPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </TenantProvider>
    </BrowserRouter>
  );
}
