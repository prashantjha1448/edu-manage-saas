import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpenCheck,
  Boxes,
  Bus,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  Globe,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  School,
  Settings,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useTenant } from '../../context/TenantContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import SeoHead from '../SeoHead.jsx';
import { SkeletonRows } from './AdminUiPrimitives.jsx';
import Phase0DashboardAndLicense, { LicenseBlockedView } from './Phase0DashboardAndLicense.jsx';
import Phase2PeopleDirectory from './Phase2PeopleDirectory.jsx';
import Phase3AdmissionsLifecycle from './Phase3AdmissionsLifecycle.jsx';
import Phase4AttendanceLeaves from './Phase4AttendanceLeaves.jsx';
import Phase5TimetableBuilder from './Phase5TimetableBuilder.jsx';
import Phase6ExamsResults from './Phase6ExamsResults.jsx';
import Phase7FinancePayroll from './Phase7FinancePayroll.jsx';
import Phase8Communication from './Phase8Communication.jsx';
import Phase9Transport from './Phase9Transport.jsx';
import Phase10Extras from './Phase10Extras.jsx';
import Phase11WebsiteCms from './Phase11WebsiteCms.jsx';
import Phase12ReportsSecurity from './Phase12ReportsSecurity.jsx';
import SettingsWorkspace from './SettingsWorkspace.jsx';

const NAV_GROUPS = [
  {
    group: 'Overview',
    items: [{ id: 'overview', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    group: 'People & Admissions',
    items: [
      { id: 'people', label: 'People & Roles', icon: Users, perms: ['people.view', 'people.manage'] },
      { id: 'admissions', label: 'Admissions & Certificates', icon: UserCheck, perms: ['admissions.view', 'admissions.manage'], feature: 'admissions' },
    ],
  },
  {
    group: 'Daily Operations',
    items: [
      { id: 'attendance', label: 'Attendance & Leaves', icon: ClipboardCheck, perms: ['attendance.view', 'attendance.manage'], feature: 'attendance' },
      { id: 'timetable', label: 'Timetable', icon: CalendarClock, perms: ['timetable.view', 'timetable.manage'], feature: 'academics' },
      { id: 'exams', label: 'Exams & Report Cards', icon: BookOpenCheck, perms: ['exams.view', 'exams.manage'], feature: 'academics' },
    ],
  },
  {
    group: 'Finance & Campus',
    items: [
      { id: 'finance', label: 'Fees & Payroll', icon: CreditCard, perms: ['finance.view', 'finance.fees.collect', 'fees.manage'], feature: 'fees' },
      { id: 'communication', label: 'Communication', icon: Megaphone, perms: ['communication.view', 'communication.manage'], feature: 'notifications' },
      { id: 'transport', label: 'Transport Fleet', icon: Bus, perms: ['transport.view', 'transport.manage'], feature: 'transport' },
      {
        id: 'extras',
        label: 'Library & Gate',
        icon: Boxes,
        perms: ['library.view', 'inventory.view', 'reception.view', 'extras.manage'],
        anyFeature: ['library', 'inventory', 'reception'],
      },
    ],
  },
  {
    group: 'Web, Reports & Settings',
    items: [
      { id: 'cms', label: 'School Website CMS', icon: Globe, perms: ['cms.view', 'cms.manage'], feature: 'custom_website' },
      { id: 'reports', label: 'Reports & Audit', icon: BarChart3, perms: ['reports.view', 'reports.export', 'settings.view', 'settings.manage'] },
      {
        id: 'settings',
        label: 'Settings',
        icon: Settings,
        perms: ['academics.view', 'academics.manage', 'settings.view', 'settings.manage', 'rbac.roles.manage', 'rbac.verify_admin'],
      },
    ],
  },
];

export default function AdminWorkspace() {
  const navigate = useNavigate();
  const { user, roles, activeSchoolId, activeRole, logout, selectSchoolRole } = useAuth();
  const { activeSite } = useTenant();
  const { resolvedTheme, toggleTheme } = useTheme();

  const [tab, setTab] = useState('overview');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const metaQuery = useAdminQuery(() => adminErpApi.getSessionMeta(activeSchoolId), [activeSchoolId]);
  const meta = metaQuery.data;
  const currentRoleEntry = roles.find((r) => r.school_id === activeSchoolId && r.role === activeRole);
  const licenseAllowed = meta ? meta.license?.allowed !== false : true;

  const canAccessItem = (item) => {
    if (!meta) return item.id === 'overview';
    const features = meta.license?.features || {};
    const perms = meta.permissions || {};
    if (item.feature && features[item.feature] !== true) {
      return false;
    }
    if (item.anyFeature && !item.anyFeature.some((f) => features[f] === true || f === 'reception')) {
      return false;
    }
    if (item.perms && item.perms.length > 0 && !item.perms.some((p) => perms[p] === true)) {
      return false;
    }
    return true;
  };

  const visibleNavGroups = NAV_GROUPS.map((grp) => ({
    ...grp,
    items: grp.items.filter(canAccessItem),
  })).filter((grp) => grp.items.length > 0);

  const visibleTabIds = visibleNavGroups.flatMap((g) => g.items.map((i) => i.id));
  const activeTab = visibleTabIds.includes(tab) ? tab : visibleTabIds[0] || 'overview';

  return (
    <div className="apple-admin-root">
      <SeoHead
        title={`${meta?.school?.name || currentRoleEntry?.school_name || 'School'} — Admin ERP`}
        description="School Admin multi-tenant management ERP workspace."
        robots="noindex, nofollow"
      />

      <header className="apple-topbar">
        <div className="apple-topbar-left">
          <button
            type="button"
            className="apple-btn apple-btn-ghost apple-btn-sm apple-mobile-only"
            aria-label="Toggle navigation drawer"
            onClick={() => setMobileOpen((v) => !v)}
          >
            <Menu size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="apple-btn apple-btn-ghost apple-btn-sm"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? <PanelLeftOpen size={16} aria-hidden="true" /> : <PanelLeftClose size={16} aria-hidden="true" />}
          </button>
          <Link to={activeSite ? `/s/${activeSite.slug}` : '/portal'} className="apple-brand-pill">
            <span className="apple-brand-icon">
              {activeSite?.logo_url ? <img src={activeSite.logo_url} alt="" /> : <School size={18} aria-hidden="true" />}
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {meta?.school?.name || currentRoleEntry?.school_name || 'School Admin'}
            </span>
          </Link>
        </div>

        <div className="apple-topbar-right">
          {roles.length > 1 && (
            <select
              aria-label="Switch school or role"
              className="apple-select"
              style={{ width: 'auto', minHeight: 34, fontSize: '0.82rem' }}
              value={`${activeSchoolId}:${activeRole}`}
              onChange={(e) => {
                const [sid, role] = e.target.value.split(':');
                selectSchoolRole(Number(sid), role);
                setTab('overview');
              }}
            >
              {roles.map((r) => (
                <option key={`${r.school_id}:${r.role}`} value={`${r.school_id}:${r.role}`}>
                  {r.school_name} — {r.role.toUpperCase()}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="apple-btn apple-btn-ghost apple-btn-sm"
            aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} appearance`}
            onClick={toggleTheme}
          >
            {resolvedTheme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
          </button>

          <span className="apple-pill apple-pill-info">{user?.name || 'Admin'}</span>

          <button
            type="button"
            className="apple-btn apple-btn-ghost apple-btn-sm"
            onClick={async () => {
              await logout();
              navigate(activeSite ? `/s/${activeSite.slug}` : '/', { replace: true });
            }}
          >
            <LogOut size={14} aria-hidden="true" /> Sign Out
          </button>
        </div>
      </header>

      <div className={`apple-shell ${collapsed ? 'apple-shell-collapsed' : ''}`}>
        <aside className={`apple-sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="School Admin ERP modules">
          {visibleNavGroups.map((grp) => (
            <div key={grp.group}>
              {!collapsed && <div className="apple-nav-group-label">{grp.group}</div>}
              {grp.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="apple-nav-btn"
                    disabled={!licenseAllowed && item.id !== 'overview'}
                    aria-current={activeTab === item.id ? 'page' : undefined}
                    title={item.label}
                    onClick={() => {
                      setTab(item.id);
                      setMobileOpen(false);
                    }}
                  >
                    <Icon size={17} aria-hidden="true" />
                    {!collapsed && <span style={{ flex: 1 }}>{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        <main className="apple-main">
          {metaQuery.loading && !meta ? (
            <SkeletonRows rows={5} />
          ) : !licenseAllowed ? (
            <LicenseBlockedView schoolId={activeSchoolId} license={meta?.license} />
          ) : (
            <>
              {activeTab === 'overview' && <Phase0DashboardAndLicense schoolId={activeSchoolId} meta={meta} onNavigate={setTab} />}
              {(activeTab === 'settings' || activeTab === 'academics') && (
                <SettingsWorkspace
                  schoolId={activeSchoolId}
                  permissions={meta?.permissions || {}}
                  meta={meta}
                  initialSection="academic"
                  onPermissionsUpdated={() => metaQuery.reload()}
                />
              )}
              {activeTab === 'people' && <Phase2PeopleDirectory schoolId={activeSchoolId} />}
              {activeTab === 'admissions' && <Phase3AdmissionsLifecycle schoolId={activeSchoolId} />}
              {activeTab === 'attendance' && <Phase4AttendanceLeaves schoolId={activeSchoolId} />}
              {activeTab === 'timetable' && <Phase5TimetableBuilder schoolId={activeSchoolId} />}
              {activeTab === 'exams' && <Phase6ExamsResults schoolId={activeSchoolId} />}
              {activeTab === 'finance' && <Phase7FinancePayroll schoolId={activeSchoolId} />}
              {activeTab === 'communication' && <Phase8Communication schoolId={activeSchoolId} />}
              {activeTab === 'transport' && <Phase9Transport schoolId={activeSchoolId} />}
              {activeTab === 'extras' && <Phase10Extras schoolId={activeSchoolId} meta={meta} />}
              {activeTab === 'cms' && <Phase11WebsiteCms schoolId={activeSchoolId} />}
              {activeTab === 'reports' && <Phase12ReportsSecurity schoolId={activeSchoolId} meta={meta} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
