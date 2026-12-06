import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ClipboardList,
  CreditCard,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Palette,
  School,
  Shield,
  Users,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import AdminPeoplePanel from '../components/AdminPeoplePanel.jsx';
import AcademicsFeesPanel from '../components/AcademicsFeesPanel.jsx';
import WebsiteCustomizerPanel from '../components/WebsiteCustomizerPanel.jsx';
import SeoHead from '../components/SeoHead.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useTenant } from '../context/TenantContext.jsx';

export default function PortalPage() {
  const navigate = useNavigate();
  const { user, roles, activeSchoolId, activeRole, loading, isAuthenticated, logout, selectSchoolRole } =
    useAuth();
  const { activeSite, resolveSchool } = useTenant();

  const [tab, setTab] = useState('overview');
  const [stats, setStats] = useState(null);

  const currentRoleEntry = roles.find(
    (r) => r.school_id === activeSchoolId && r.role === activeRole
  );

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      navigate('/login', { replace: true });
    } else if (!loading && isAuthenticated && !activeSchoolId && user?.isPlatformAdmin) {
      navigate('/platform-admin', { replace: true });
    }
  }, [loading, isAuthenticated, activeSchoolId, user, navigate]);

  useEffect(() => {
    if (currentRoleEntry?.school_code && activeSite?.id !== currentRoleEntry.school_id) {
      resolveSchool({ code: currentRoleEntry.school_code });
    }
  }, [currentRoleEntry, activeSite?.id, resolveSchool]);

  useEffect(() => {
    if (!activeSchoolId || activeRole !== 'admin') {
      setStats(null);
      return;
    }
    apiRequest(`/schools/${activeSchoolId}/admin/dashboard`)
      .then((res) => setStats(res?.data || null))
      .catch(() => setStats(null));
  }, [activeSchoolId, activeRole]);

  if (loading || !isAuthenticated) {
    return (
      <main className="container" style={{ paddingBlock: '3rem' }}>
        <p>Loading school portal...</p>
      </main>
    );
  }

  const isAdmin = activeRole === 'admin';
  const navItems = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    ...(isAdmin
      ? [
          { id: 'customizer', label: 'Website Customizer', icon: Palette },
          { id: 'students', label: 'Students', icon: Users },
          { id: 'teachers', label: 'Teachers', icon: Users },
          { id: 'staff', label: 'Staff / Guard / Driver', icon: Users },
          { id: 'applications', label: 'Admissions & Transfers', icon: ClipboardList },
        ]
      : []),
    { id: 'academics', label: 'Academics & Classes', icon: BookOpen },
    { id: 'fees', label: 'Fees & Transport', icon: CreditCard },
    ...(isAdmin ? [{ id: 'audit', label: 'Audit Logs', icon: FileCheck2 }] : []),
  ];

  return (
    <div>
      <SeoHead
        title={`${activeSite?.name || currentRoleEntry?.school_name || 'School'} Portal`}
        description="Tenant-isolated school management workspace."
        robots="noindex, nofollow"
      />
      <header className="site-header">
        <div className="container header-inner">
          <Link to={activeSite ? `/s/${activeSite.slug}` : '/'} className="brand-link">
            <span className="brand-mark">
              {activeSite?.logo_url ? (
                <img src={activeSite.logo_url} alt={`${activeSite.name} logo`} />
              ) : (
                <School size={20} aria-hidden="true" />
              )}
            </span>
            <span>{activeSite?.name || currentRoleEntry?.school_name || 'School Portal'}</span>
          </Link>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
            {roles.length > 1 ? (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                <span className="visually-hidden">Switch school or role</span>
                <select
                  aria-label="Switch school or role"
                  value={`${activeSchoolId}:${activeRole}`}
                  onChange={(e) => {
                    const [sid, role] = e.target.value.split(':');
                    selectSchoolRole(Number(sid), role);
                    setTab('overview');
                  }}
                  style={{ minHeight: 36, borderRadius: 8, padding: '0.25rem 0.5rem', border: '1px solid #94a3b8' }}
                >
                  {roles.map((r) => (
                    <option key={`${r.school_id}:${r.role}`} value={`${r.school_id}:${r.role}`}>
                      {r.school_name} — {r.role.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="badge">
                <Shield size={13} aria-hidden="true" /> {activeRole?.toUpperCase()}
              </span>
            )}

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                await logout();
                navigate(activeSite ? `/s/${activeSite.slug}` : '/', { replace: true });
              }}
            >
              <LogOut size={15} aria-hidden="true" /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <div className="portal-shell">
        <nav className="portal-sidebar" aria-label="Portal modules">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="portal-nav-btn"
                aria-current={tab === item.id ? 'page' : undefined}
                onClick={() => setTab(item.id)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <main className="portal-main">
          {tab === 'overview' && (
            <section>
              <h1 style={{ marginTop: 0 }}>
                {activeSite?.name || currentRoleEntry?.school_name} — {activeRole?.toUpperCase()} Portal
              </h1>
              <p style={{ color: 'var(--text-muted)' }}>
                Signed in as <strong>{user.name}</strong> ({user.email || user.phone}). All queries
                are isolated strictly to <strong>School ID #{activeSchoolId}</strong> (
                <code>{currentRoleEntry?.school_code}</code>).
              </p>

              {isAdmin && stats && (
                <div className="grid-auto" style={{ marginTop: '1.25rem' }}>
                  <div className="card">
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Active Students</div>
                    <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--brand-primary)' }}>
                      {stats.students?.active_students ?? 0}
                    </div>
                  </div>
                  <div className="card">
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Teachers</div>
                    <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--brand-primary)' }}>
                      {stats.teachers?.active_teachers ?? 0}
                    </div>
                  </div>
                  <div className="card">
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Staff (Guard/Driver)</div>
                    <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--brand-primary)' }}>
                      {stats.staff?.active_staff ?? 0}
                    </div>
                  </div>
                  <div className="card">
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Pending Applications</div>
                    <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--brand-primary)' }}>
                      {(stats.applications?.pending ?? 0) + (stats.applications?.verified ?? 0)}
                    </div>
                  </div>
                  <div className="card">
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Fees Collected</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--brand-primary)' }}>
                      ₹{((stats.fees?.collectedPaise ?? 0) / 100).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
              )}

              {isAdmin && (
                <div className="card" style={{ marginTop: '1.25rem', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                  <div>
                    <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem' }}>
                      Customize Your School&apos;s Public Website
                    </h2>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                      Update hero heading, images, promo video, bio, colors, and custom domain for{' '}
                      {activeSite?.name || currentRoleEntry?.school_name}.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setTab('customizer')}
                  >
                    Open Website Customizer
                  </button>
                </div>
              )}
            </section>
          )}

          {tab === 'customizer' && isAdmin && <WebsiteCustomizerPanel schoolId={activeSchoolId} />}

          {['students', 'teachers', 'staff', 'applications', 'audit'].includes(tab) && isAdmin && (
            <AdminPeoplePanel schoolId={activeSchoolId} mode={tab} />
          )}

          {(tab === 'academics' || tab === 'fees') && (
            <AcademicsFeesPanel schoolId={activeSchoolId} activeRole={activeRole} section={tab} />
          )}
        </main>
      </div>
    </div>
  );
}
