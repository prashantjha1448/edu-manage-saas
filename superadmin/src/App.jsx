import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Activity, Building2, Inbox, LogOut, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useTheme } from './context/ThemeContext.jsx';
import {
  hydratePlatformSession,
  selectPlatformAuth,
  setActiveTab,
} from './store/authSlice.js';
import {
  formatApiError,
  useGetPlansQuery,
  useGetSchoolsQuery,
  useLogoutPlatformMutation,
} from './store/platformApi.js';
import LoginPage from './pages/LoginPage.jsx';
import SchoolsLicensesPanel from './components/SchoolsLicensesPanel.jsx';
import LeadsPanel from './components/LeadsPanel.jsx';
import UsageErrorsSupportPanel from './components/UsageErrorsSupportPanel.jsx';

const TABS = [
  { id: 'schools', label: 'Schools & Licenses', icon: Building2 },
  { id: 'leads', label: 'Demo Leads', icon: Inbox },
  { id: 'support', label: 'Usage, Errors & Support', icon: Activity },
];

const THEME_ICON = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

export default function App() {
  const dispatch = useDispatch();
  const { theme, cycleTheme } = useTheme();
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

  const [logoutPlatform, { isLoading: loggingOut }] = useLogoutPlatformMutation();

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

  const activeCount = schools.filter((s) => s.license_status === 'active').length;
  const restrictedCount = schools.filter((s) =>
    ['locked', 'expired', 'limited', 'grace'].includes(s.license_status),
  ).length;
  const loadError = schoolsError || plansError;
  const ThemeIcon = THEME_ICON[theme] || Monitor;

  return (
    <>
      <header className="sa-header">
        <div className="sa-header-in">
          <div className="sa-brand">
            <ShieldCheck size={20} aria-hidden="true" />
            <span>SchoolHub Super Admin</span>
          </div>
          <div className="sa-actions">
            <span className="sa-muted">
              {admin?.name} ({admin?.email})
            </span>
            <button
              type="button"
              className="sa-btn"
              onClick={cycleTheme}
              title={`Theme: ${theme}`}
              aria-label={`Switch theme (current: ${theme})`}
            >
              <ThemeIcon size={15} aria-hidden="true" />
              {theme}
            </button>
            <button
              type="button"
              className="sa-btn"
              disabled={loggingOut}
              onClick={() => logoutPlatform()}
            >
              <LogOut size={15} aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="sa-main">
        {devBypassNotice && (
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

        <div className="sa-grid" style={{ marginBottom: 18 }}>
          <div className="sa-kpi">
            <span className="sa-muted">Total Tenant Schools</span>
            <strong>{schools.length}</strong>
          </div>
          <div className="sa-kpi">
            <span className="sa-muted">Active Licenses</span>
            <strong>{activeCount}</strong>
          </div>
          <div className="sa-kpi">
            <span className="sa-muted">Grace / Limited / Locked / Expired</span>
            <strong>{restrictedCount}</strong>
          </div>
          <div className="sa-kpi">
            <span className="sa-muted">Available Plans</span>
            <strong>{plans.length}</strong>
          </div>
        </div>

        <nav className="sa-tabs" aria-label="Platform owner sections">
          {TABS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="sa-tab"
                aria-current={activeTab === item.id ? 'page' : undefined}
                onClick={() => dispatch(setActiveTab(item.id))}
              >
                <Icon size={15} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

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

        {activeTab === 'leads' && <LeadsPanel plans={plans} />}

        {activeTab === 'support' && <UsageErrorsSupportPanel schools={schools} />}
      </main>
    </>
  );
}
