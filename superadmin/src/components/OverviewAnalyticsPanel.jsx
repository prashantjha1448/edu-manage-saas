import { useDispatch } from 'react-redux';
import {
  Activity,
  BarChart3,
  Building2,
  CalendarClock,
  CreditCard,
  Inbox,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { navigateToSchoolDetail, setActiveTab } from '../store/authSlice.js';
import {
  formatApiError,
  useGetAnalyticsOverviewQuery,
} from '../store/platformApi.js';
import {
  formatDateTime,
  formatInr,
  paymentModeLabel,
  statusTone,
} from '../utils/formatters.js';

function BarRow({ label, count, max, rightText, tone = '' }) {
  const pct = max > 0 ? Math.min(100, Math.round((count / max) * 100)) : 0;
  return (
    <div className="sa-bar-row">
      <div className="sa-bar-head">
        <span>{label}</span>
        <strong>{rightText ?? count}</strong>
      </div>
      <div className="sa-bar-track" aria-hidden="true">
        <div className={`sa-bar-fill ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function OverviewAnalyticsPanel({ schools }) {
  const dispatch = useDispatch();
  const { data, isFetching, error, refetch } = useGetAnalyticsOverviewQuery();

  if (error) {
    return (
      <div className="sa-banner error" role="alert">
        {formatApiError(error, 'Unable to load analytics overview (approve migration 031 if not applied yet).')}
      </div>
    );
  }

  if (!data && isFetching) {
    return (
      <div className="sa-card" role="status" aria-live="polite">
        Loading platform analytics…
      </div>
    );
  }

  const schoolsSummary = data?.schoolsSummary || {
    totalSchools: schools.length,
    activeSchools: schools.filter((s) => s.license_status === 'active').length,
    inactiveSchools: schools.filter((s) => s.license_status !== 'active').length,
    suspendedSchools: schools.filter((s) => ['locked', 'expired'].includes(s.license_status)).length,
    pendingApplications: 0,
    expiringLicensesCount: 0,
    expiringLicenses: [],
    byStatus: {},
  };
  const adoption = data?.adoptionSummary || {
    totalStudents: 0,
    totalTeachers: 0,
    totalStaff: 0,
    totalSchoolAdmins: 0,
    totalParents: 0,
    totalRegisteredUsers: 0,
    perSchoolAdoption: [],
  };
  const tickets = data?.ticketsSummary || {
    openCount: 0,
    inProgressCount: 0,
    criticalOpenCount: 0,
    resolvedCount: 0,
  };
  const crashes = data?.crashSummary || {
    crashes24h: 0,
    crashes7d: 0,
    serverCrashes5xx: 0,
  };
  const billing = data?.billingSummary || {
    totalRevenuePaise: 0,
    monthRevenuePaise: 0,
    overdueDueCount: 0,
    dueSoonCount: 0,
    byPaymentMode: [],
    monthlyTrend: [],
  };
  const recentActivities = data?.recentActivities || [];

  const maxSchoolUsers = Math.max(
    1,
    ...(adoption.perSchoolAdoption || []).map((item) => Number(item.total_users || 0)),
  );
  const maxPaymentTotal = Math.max(
    1,
    ...(billing.byPaymentMode || []).map((item) => Number(item.totalPaise || 0)),
  );
  const maxMonthlyRevenue = Math.max(
    1,
    ...(billing.monthlyTrend || []).map((item) => Number(item.revenuePaise || 0)),
  );

  return (
    <section aria-label="Enterprise Super Admin Dashboard">
      <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Enterprise Overview</h1>
          <p className="sa-muted" style={{ margin: '3px 0 0' }}>
            Real-time health across tenant schools, pending onboarding, licenses, MRR, user adoption, tickets, and crashes.
          </p>
        </div>
        <button type="button" className="sa-btn" onClick={refetch} disabled={isFetching}>
          <RefreshCw size={15} aria-hidden="true" />
          {isFetching ? 'Refreshing…' : 'Refresh Dashboard'}
        </button>
      </div>

      <div className="sa-grid" style={{ marginBottom: 16 }}>
        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <Building2 size={15} aria-hidden="true" />
            <span>Total / Active Schools</span>
          </div>
          <strong>
            {schoolsSummary.totalSchools} / {schoolsSummary.activeSchools}
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            Suspended / Expired: {schoolsSummary.suspendedSchools} · Inactive total: {schoolsSummary.inactiveSchools}
          </div>
        </div>

        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <Inbox size={15} aria-hidden="true" />
            <span>Pending Applications</span>
          </div>
          <strong>{schoolsSummary.pendingApplications}</strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            <button
              type="button"
              className="sa-btn"
              style={{ minHeight: 26, padding: '2px 10px', fontSize: 12 }}
              onClick={() => dispatch(setActiveTab('leads'))}
            >
              Review Inquiries
            </button>
          </div>
        </div>

        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <Users size={15} aria-hidden="true" />
            <span>Students &amp; Teachers</span>
          </div>
          <strong>
            {adoption.totalStudents} / {adoption.totalTeachers}
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            Total active software accounts: {adoption.totalRegisteredUsers} ({adoption.totalSchoolAdmins} Admins)
          </div>
        </div>

        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <CreditCard size={15} aria-hidden="true" />
            <span>Monthly Recurring Revenue (MRR)</span>
          </div>
          <strong>{formatInr(billing.mrrPaise)}</strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            This month collected: {formatInr(billing.monthRevenuePaise)} · Overdue dues: {billing.overdueDueCount}
          </div>
        </div>

        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <CalendarClock size={15} aria-hidden="true" />
            <span>Expiring Licenses (30d)</span>
          </div>
          <strong>{schoolsSummary.expiringLicensesCount}</strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            Dues in 14d: {billing.dueSoonCount}
          </div>
        </div>

        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <ShieldAlert size={15} aria-hidden="true" />
            <span>Open Tickets / 24h Crashes</span>
          </div>
          <strong>
            {tickets.openCount + tickets.inProgressCount} / {crashes.crashes24h}
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            Critical tickets: {tickets.criticalOpenCount} · Total 5xx: {crashes.serverCrashes5xx}
          </div>
        </div>
      </div>

      <div className="sa-two-col">
        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <BarChart3 size={17} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 16 }}>License Status Distribution</h2>
            </div>
            <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('schools'))}>
              Manage Licenses
            </button>
          </div>
          <div className="sa-bar-list">
            <BarRow label="Active" count={schoolsSummary.byStatus?.active || 0} max={schoolsSummary.totalSchools} tone="ok" />
            <BarRow label="Grace" count={schoolsSummary.byStatus?.grace || 0} max={schoolsSummary.totalSchools} tone="warn" />
            <BarRow label="Limited" count={schoolsSummary.byStatus?.limited || 0} max={schoolsSummary.totalSchools} tone="warn" />
            <BarRow label="Expired" count={schoolsSummary.byStatus?.expired || 0} max={schoolsSummary.totalSchools} tone="danger" />
            <BarRow label="Locked (Suspended)" count={schoolsSummary.byStatus?.locked || 0} max={schoolsSummary.totalSchools} tone="danger" />
            <BarRow label="Unassigned" count={schoolsSummary.byStatus?.unassigned || 0} max={schoolsSummary.totalSchools} />
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <Users size={17} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 16 }}>Software Adoption by School</h2>
            </div>
            <span className="sa-muted">Top schools by active users</span>
          </div>
          <div className="sa-bar-list">
            {adoption.perSchoolAdoption.length === 0 ? (
              <p className="sa-muted">No schools onboarded yet.</p>
            ) : (
              adoption.perSchoolAdoption.map((row) => (
                <BarRow
                  key={row.id}
                  label={`${row.name} (${row.code})`}
                  count={row.total_users}
                  max={maxSchoolUsers}
                  rightText={`${row.total_users} users (${row.students}S · ${row.teachers}T)`}
                  tone={row.license_status === 'active' ? 'ok' : 'warn'}
                />
              ))
            )}
          </div>
        </div>
      </div>

      <div className="sa-two-col">
        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Monthly Revenue &amp; Payment Modes</h2>
            <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('billing'))}>
              Billing Ledger
            </button>
          </div>
          <div className="sa-bar-list" style={{ marginBottom: 14 }}>
            {(billing.monthlyTrend || []).length === 0 ? (
              <p className="sa-muted" style={{ margin: 0 }}>No paid monthly billing entries yet.</p>
            ) : (
              billing.monthlyTrend.map((m) => (
                <BarRow
                  key={m.month}
                  label={`${m.month} (${m.transactions} txns)`}
                  count={m.revenuePaise}
                  max={maxMonthlyRevenue}
                  rightText={formatInr(m.revenuePaise)}
                />
              ))
            )}
          </div>
          <div className="sa-subcard">
            <strong style={{ fontSize: 13 }}>Payment Modes</strong>
            <div className="sa-bar-list" style={{ marginTop: 8 }}>
              {billing.byPaymentMode.length === 0 ? (
                <span className="sa-muted">No payments logged yet.</span>
              ) : (
                billing.byPaymentMode.map((m) => (
                  <BarRow
                    key={m.paymentMode}
                    label={`${paymentModeLabel(m.paymentMode)} (${m.count})`}
                    count={m.totalPaise}
                    max={maxPaymentTotal}
                    rightText={formatInr(m.totalPaise)}
                    tone="ok"
                  />
                ))
              )}
            </div>
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <Activity size={17} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 16 }}>Recent Activities &amp; Expiring Licenses</h2>
            </div>
            <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('tickets'))}>
              Tickets &amp; Crashes
            </button>
          </div>

          {schoolsSummary.expiringLicenses?.length > 0 && (
            <div className="sa-subcard" style={{ marginBottom: 12 }}>
              <strong style={{ fontSize: 13 }}>
                Expiring Within 30 Days ({schoolsSummary.expiringLicensesCount ?? schoolsSummary.expiringLicenses.length})
              </strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {schoolsSummary.expiringLicenses.map((lic) => (
                  <li key={lic.id}>
                    <strong>{lic.name} ({lic.code})</strong> — ends {formatDateTime(lic.ends_at)}{' '}
                    <button
                      type="button"
                      className="sa-btn"
                      style={{ minHeight: 24, padding: '1px 8px', fontSize: 11 }}
                      onClick={() => dispatch(navigateToSchoolDetail(lic.id))}
                    >
                      Renew
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="sa-subcard">
            <strong style={{ fontSize: 13 }}>Recent Platform Activities</strong>
            {recentActivities.length === 0 ? (
              <div className="sa-muted" style={{ marginTop: 6 }}>No recorded platform activities yet.</div>
            ) : (
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {recentActivities.map((act, idx) => (
                  <li key={`${act.kind}-${act.code}-${idx}`} style={{ marginBottom: 5 }}>
                    <span className={`sa-badge ${statusTone(act.kind === 'ticket' ? 'warn' : 'active')}`}>
                      {act.kind}
                    </span>{' '}
                    <strong>{act.code}:</strong> {act.title || '—'} ·{' '}
                    <span className="sa-muted">{act.subtitle} ({formatDateTime(act.created_at)})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
