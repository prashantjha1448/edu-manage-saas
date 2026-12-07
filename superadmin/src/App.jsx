import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { BarChart3, Building2, CreditCard, FileCheck2, Wrench } from 'lucide-react';
import { hydratePlatformSession, selectPlatformAuth } from './store/authSlice.js';
import {
  formatApiError,
  useGetPlansQuery,
  useGetSchoolsQuery,
} from './store/platformApi.js';
import LoginPage from './pages/LoginPage.jsx';
import EnterpriseLayout from './components/EnterpriseLayout.jsx';
import OverviewAnalyticsPanel from './components/OverviewAnalyticsPanel.jsx';
import SchoolsLicensesPanel from './components/SchoolsLicensesPanel.jsx';
import LeadsPanel from './components/LeadsPanel.jsx';
import PurchasesPanel from './components/PurchasesPanel.jsx';
import SupportSystemPanel from './components/SupportSystemPanel.jsx';

const TABS = [
  { id: 'overview', label: 'Dashboard', icon: BarChart3 },
  { id: 'schools', label: 'Schools', icon: Building2 },
  { id: 'applications', label: 'Applications & Verification', icon: FileCheck2 },
  { id: 'billing', label: 'Billing & Licenses', icon: CreditCard },
  { id: 'system', label: 'Support & System', icon: Wrench },
];

export default function App() {
  const dispatch = useDispatch();
  const { admin, loading: authLoading, devBypassNotice, activeTab } = useSelector(selectPlatformAuth);
  const isAuthenticated = Boolean(admin);

  useEffect(() => {
    dispatch(hydratePlatformSession());
  }, [dispatch]);

  const {
    data: schools = [],
    isFetching: schoolsLoading,
    error: schoolsError,
    refetch: refetchSchools,
  } = useGetSchoolsQuery(undefined, { skip: !isAuthenticated });

  const {
    data: plans = [],
    error: plansError,
    refetch: refetchPlans,
  } = useGetPlansQuery(undefined, { skip: !isAuthenticated });

  if (authLoading) {
    return (
      <main className="sa-main" style={{ paddingTop: 64 }}>
        <div className="sa-card">Checking platform admin session…</div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const loadError = schoolsError || plansError;

  return (
    <EnterpriseLayout navItems={TABS}>
      {import.meta.env.DEV && devBypassNotice && (
        <div className="sa-banner warn" role="status">
          <strong>Dev/Testing 2FA Bypass Active:</strong> You signed in without TOTP because{' '}
          <code>ALLOW_DEV_PLATFORM_2FA_BYPASS=true</code> is enabled in non-production backend mode.
          In production (<code>NODE_ENV=production</code>), mandatory TOTP 2FA is always enforced.
        </div>
      )}

      {loadError && (
        <div className="sa-banner error" role="alert">
          {formatApiError(loadError, 'Failed to load platform workspace.')}
        </div>
      )}

      {activeTab === 'overview' && <OverviewAnalyticsPanel schools={schools} />}

      {activeTab === 'schools' && (
        <SchoolsLicensesPanel
          schools={schools}
          plans={plans}
          loading={schoolsLoading}
          onReload={() => {
            refetchSchools();
            refetchPlans();
          }}
        />
      )}

      {activeTab === 'applications' && <LeadsPanel plans={plans} />}

      {activeTab === 'billing' && <PurchasesPanel schools={schools} plans={plans} />}

      {activeTab === 'system' && <SupportSystemPanel schools={schools} />}
    </EnterpriseLayout>
  );
}
