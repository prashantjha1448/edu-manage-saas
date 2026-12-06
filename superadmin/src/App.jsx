import { useCallback, useEffect, useState } from 'react';
import { Activity, Building2, Inbox, LogOut, ShieldCheck } from 'lucide-react';
import { platformData } from './api/platformClient.js';
import { usePlatformAuth } from './context/PlatformAuthContext.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SchoolsLicensesPanel from './components/SchoolsLicensesPanel.jsx';
import LeadsPanel from './components/LeadsPanel.jsx';
import UsageErrorsSupportPanel from './components/UsageErrorsSupportPanel.jsx';

const TABS = [
  { id: 'schools', label: 'Schools & Licenses', icon: Building2 },
  { id: 'leads', label: 'Demo Leads', icon: Inbox },
  { id: 'support', label: 'Usage, Errors & Support', icon: Activity },
];

export default function App() {
  const { admin, loading: authLoading, isAuthenticated, devBypassNotice, logout } = usePlatformAuth();

  const [tab, setTab] = useState('schools');
  const [schools, setSchools] = useState([]);
  const [plans, setPlans] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedSchoolId, setSelectedSchoolId] = useState('');

  const loadWorkspace = useCallback(async () => {
    if (!isAuthenticated) return;
    setDataLoading(true);
    setError('');
    try {
      const [schoolsRes, plansRes] = await Promise.all([
        platformData('/platform/schools'),
        platformData('/platform/plans'),
      ]);
      const nextSchools = Array.isArray(schoolsRes) ? schoolsRes : [];
      setSchools(nextSchools);
      setPlans(Array.isArray(plansRes) ? plansRes : []);
      if (nextSchools.length > 0 && !selectedSchoolId) {
        setSelectedSchoolId(String(nextSchools[0].id));
      }
    } catch (err) {
      setError(err.message || 'Failed to load platform workspace.');
    } finally {
      setDataLoading(false);
    }
  }, [isAuthenticated, selectedSchoolId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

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
            <button type="button" className="sa-btn" onClick={logout}>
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

        {error && (
          <div className="sa-banner error" role="alert">
            {error}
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
                aria-current={tab === item.id ? 'page' : undefined}
                onClick={() => setTab(item.id)}
              >
                <Icon size={15} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {tab === 'schools' && (
          <SchoolsLicensesPanel
            schools={schools}
            plans={plans}
            loading={dataLoading}
            onReload={loadWorkspace}
            onSelectSchoolForSupport={(schoolId) => {
              setSelectedSchoolId(String(schoolId));
              setTab('support');
            }}
          />
        )}

        {tab === 'leads' && (
          <LeadsPanel
            plans={plans}
            onProvisioned={loadWorkspace}
          />
        )}

        {tab === 'support' && (
          <UsageErrorsSupportPanel
            schools={schools}
            selectedSchoolId={selectedSchoolId}
            onSelectSchoolId={setSelectedSchoolId}
          />
        )}
      </main>
    </>
  );
}
