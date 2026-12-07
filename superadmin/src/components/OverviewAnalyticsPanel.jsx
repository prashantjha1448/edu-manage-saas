import { useDispatch } from 'react-redux';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarClock,
  CreditCard,
  Inbox,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  navigateToSchoolDetail,
  navigateToSchoolsFilter,
  navigateToSystemTab,
  setActiveTab,
} from '../store/authSlice.js';
import {
  formatApiError,
  useGetAnalyticsOverviewQuery,
  useGetNotificationsFeedQuery,
} from '../store/platformApi.js';
import {
  formatDateOnly,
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
  const { data: alerts = [] } = useGetNotificationsFeedQuery();

  if (error) {
    return (
      <div className="sa-banner error" role="alert">
        {formatApiError(error, 'Unable to load analytics overview.')}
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
    totalRegisteredUsers: 0,
    totalSchoolAdmins: 0,
    perSchoolAdoption: [],
  };
  const tickets = data?.ticketsSummary || { openCount: 0, inProgressCount: 0, criticalOpenCount: 0 };
  const crashes = data?.crashSummary || { crashes24h: 0, serverCrashes5xx: 0 };
  const billing = data?.billingSummary || {
    mrrPaise: 0,
    totalRevenuePaise: 0,
    monthRevenuePaise: 0,
    overdueDueCount: 0,
    dueSoonCount: 0,
    byPaymentMode: [],
    monthlyTrend: [],
    upcomingRenewals: [],
  };
  const schoolGrowth = data?.schoolGrowth || [];
  const actionRequired = data?.actionRequired || {
    pendingApplications: schoolsSummary.pendingApplications,
    overduePayments: billing.overdueDueCount,
    expiringLicenses: schoolsSummary.expiringLicensesCount,
    criticalTickets: tickets.criticalOpenCount,
    crashes24h: crashes.crashes24h,
  };
  const recentActivities = data?.recentActivities || [];

  const maxSchoolUsers = Math.max(1, ...(adoption.perSchoolAdoption || []).map((i) => Number(i.total_users || 0)));
  const maxPaymentTotal = Math.max(1, ...(billing.byPaymentMode || []).map((i) => Number(i.totalPaise || 0)));
  const maxMonthlyRevenue = Math.max(1, ...(billing.monthlyTrend || []).map((i) => Number(i.revenuePaise || 0)));
  const maxGrowth = Math.max(1, ...schoolGrowth.map((i) => Number(i.new_schools || 0)));
  const criticalAlerts = alerts.filter((a) => a.severity === 'danger').slice(0, 6);

  return (
    <section aria-label="Super Admin Executive Dashboard">
      <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Platform Dashboard</h1>
          <p className="sa-muted" style={{ margin: '3px 0 0' }}>
            Click any KPI or alert to jump directly to its filtered management view.
          </p>
        </div>
        <button type="button" className="sa-btn" onClick={refetch} disabled={isFetching}>
          <RefreshCw size={15} aria-hidden="true" />
          {isFetching ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <div className="sa-grid" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className="sa-kpi"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => dispatch(navigateToSchoolsFilter(''))}
        >
          <div className="sa-actions sa-muted">
            <Building2 size={15} aria-hidden="true" />
            <span>Total / Active / Suspended Schools</span>
          </div>
          <strong>
            {schoolsSummary.totalSchools} / {schoolsSummary.activeSchools} / {schoolsSummary.suspendedSchools}
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>Open all schools →</div>
        </button>

        <button
          type="button"
          className="sa-kpi"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => dispatch(setActiveTab('applications'))}
        >
          <div className="sa-actions sa-muted">
            <Inbox size={15} aria-hidden="true" />
            <span>Pending Applications</span>
          </div>
          <strong>{schoolsSummary.pendingApplications}</strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>Review applications →</div>
        </button>

        <button
          type="button"
          className="sa-kpi"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => dispatch(navigateToSchoolsFilter('active'))}
        >
          <div className="sa-actions sa-muted">
            <Users size={15} aria-hidden="true" />
            <span>Students &amp; Teachers</span>
          </div>
          <strong>
            {adoption.totalStudents} / {adoption.totalTeachers}
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            {adoption.totalRegisteredUsers} total users ({adoption.totalSchoolAdmins} Admins)
          </div>
        </button>

        <button
          type="button"
          className="sa-kpi"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => dispatch(setActiveTab('billing'))}
        >
          <div className="sa-actions sa-muted">
            <CreditCard size={15} aria-hidden="true" />
            <span>MRR / Collected Revenue</span>
          </div>
          <strong>
            {formatInr(billing.mrrPaise)} / {formatInr(billing.totalRevenuePaise)}
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            Overdue payments: {billing.overdueDueCount} →
          </div>
        </button>

        <button
          type="button"
          className="sa-kpi"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => dispatch(navigateToSchoolsFilter('expiring'))}
        >
          <div className="sa-actions sa-muted">
            <CalendarClock size={15} aria-hidden="true" />
            <span>Expiring Soon / Upcoming Renewals</span>
          </div>
          <strong>
            {schoolsSummary.expiringLicensesCount} / {(billing.upcomingRenewals || []).length}
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>View expiring licenses →</div>
        </button>

        <button
          type="button"
          className="sa-kpi"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => dispatch(navigateToSystemTab({ subTab: crashes.crashes24h > 0 ? 'crashes' : 'tickets' }))}
        >
          <div className="sa-actions sa-muted">
            <ShieldAlert size={15} aria-hidden="true" />
            <span>Open Tickets / 24h Crashes</span>
          </div>
          <strong>
            {tickets.openCount + tickets.inProgressCount} / {crashes.crashes24h}
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            Critical tickets: {tickets.criticalOpenCount} →
          </div>
        </button>
      </div>

      <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div className="sa-actions">
            <AlertTriangle size={17} aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: 16 }}>Action Required</h2>
          </div>
          <span className="sa-muted">Priority items needing owner attention</span>
        </div>
        <div className="sa-actions">
          <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('applications'))}>
            Pending Applications: <strong>{actionRequired.pendingApplications}</strong>
          </button>
          <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('billing'))}>
            Overdue Payments: <strong>{actionRequired.overduePayments}</strong>
          </button>
          <button type="button" className="sa-btn" onClick={() => dispatch(navigateToSchoolsFilter('expiring'))}>
            Expiring Licenses (30d): <strong>{actionRequired.expiringLicenses}</strong>
          </button>
          <button type="button" className="sa-btn" onClick={() => dispatch(navigateToSystemTab({ subTab: 'tickets' }))}>
            Critical Tickets: <strong>{actionRequired.criticalTickets}</strong>
          </button>
          <button type="button" className="sa-btn" onClick={() => dispatch(navigateToSystemTab({ subTab: 'crashes' }))}>
            24h Server Crashes: <strong>{actionRequired.crashes24h}</strong>
          </button>
        </div>
      </div>

      <div className="sa-two-col">
        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <TrendingUp size={17} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 16 }}>School Growth &amp; Status Breakdown</h2>
            </div>
            <button type="button" className="sa-btn" onClick={() => dispatch(navigateToSchoolsFilter(''))}>
              All Schools
            </button>
          </div>
          <div className="sa-bar-list" style={{ marginBottom: 14 }}>
            {schoolGrowth.length === 0 ? (
              <p className="sa-muted" style={{ margin: 0 }}>No recent school signups in last 6 months.</p>
            ) : (
              schoolGrowth.map((g) => (
                <BarRow
                  key={g.month}
                  label={g.month}
                  count={g.new_schools}
                  max={maxGrowth}
                  rightText={`${g.new_schools} new schools`}
                  tone="ok"
                />
              ))
            )}
          </div>
          <div className="sa-subcard">
            <strong style={{ fontSize: 13 }}>License Status Distribution</strong>
            <div className="sa-bar-list" style={{ marginTop: 8 }}>
              <BarRow label="Active" count={schoolsSummary.byStatus?.active || 0} max={schoolsSummary.totalSchools} tone="ok" />
              <BarRow label="Grace / Limited" count={(schoolsSummary.byStatus?.grace || 0) + (schoolsSummary.byStatus?.limited || 0)} max={schoolsSummary.totalSchools} tone="warn" />
              <BarRow label="Suspended / Expired" count={schoolsSummary.suspendedSchools} max={schoolsSummary.totalSchools} tone="danger" />
            </div>
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <BarChart3 size={17} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 16 }}>Revenue Trend &amp; Payment Modes</h2>
            </div>
            <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('billing'))}>
              Billing &amp; Licenses
            </button>
          </div>
          <div className="sa-bar-list" style={{ marginBottom: 14 }}>
            {(billing.monthlyTrend || []).length === 0 ? (
              <p className="sa-muted" style={{ margin: 0 }}>No paid billing entries yet.</p>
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
      </div>

      <div className="sa-two-col">
        <div className="sa-card">
          <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Expiring Licenses &amp; Upcoming Renewals (30d)</h2>
          <div className="sa-subcard" style={{ marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>
              Licenses Expiring Soon ({schoolsSummary.expiringLicensesCount})
            </strong>
            {schoolsSummary.expiringLicenses?.length === 0 ? (
              <div className="sa-muted" style={{ marginTop: 6 }}>No licenses expiring in the next 30 days.</div>
            ) : (
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {schoolsSummary.expiringLicenses.map((lic) => (
                  <li key={lic.id} style={{ marginBottom: 4 }}>
                    <strong>{lic.name} ({lic.code})</strong> — ends {formatDateOnly(lic.ends_at)}{' '}
                    <button
                      type="button"
                      className="sa-btn"
                      style={{ minHeight: 24, padding: '1px 8px', fontSize: 11 }}
                      onClick={() => dispatch(navigateToSchoolDetail(lic.id))}
                    >
                      Open Profile
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="sa-subcard">
            <strong style={{ fontSize: 13 }}>Upcoming Renewals ({(billing.upcomingRenewals || []).length})</strong>
            {(billing.upcomingRenewals || []).length === 0 ? (
              <div className="sa-muted" style={{ marginTop: 6 }}>No scheduled payment dues in the next 30 days.</div>
            ) : (
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {billing.upcomingRenewals.map((ren) => (
                  <li key={ren.id} style={{ marginBottom: 4 }}>
                    <strong>{ren.name} ({ren.code})</strong> — due {formatDateOnly(ren.next_due_at)} ·{' '}
                    {formatInr(ren.next_due_amount_paise)}{' '}
                    <button
                      type="button"
                      className="sa-btn"
                      style={{ minHeight: 24, padding: '1px 8px', fontSize: 11 }}
                      onClick={() => dispatch(navigateToSchoolDetail(ren.id))}
                    >
                      Renew
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <Activity size={17} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 16 }}>Critical Alerts &amp; Recent Activities</h2>
            </div>
            <button type="button" className="sa-btn" onClick={() => dispatch(navigateToSystemTab({ subTab: 'audit' }))}>
              Audit Center
            </button>
          </div>

          {criticalAlerts.length > 0 && (
            <div className="sa-subcard" style={{ marginBottom: 10 }}>
              <strong style={{ fontSize: 13 }}>Critical Alerts ({criticalAlerts.length})</strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {criticalAlerts.map((alert) => (
                  <li key={alert.id} style={{ marginBottom: 4 }}>
                    <span className="sa-badge danger">{alert.category}</span> <strong>{alert.title}</strong>{' '}
                    <button
                      type="button"
                      className="sa-btn"
                      style={{ minHeight: 24, padding: '1px 8px', fontSize: 11 }}
                      onClick={() => {
                        if (alert.targetTab === 'schools' && alert.schoolId) {
                          dispatch(navigateToSchoolDetail(alert.schoolId));
                        } else if (alert.category === 'crash' || alert.targetTab === 'tickets') {
                          dispatch(
                            navigateToSystemTab({
                              subTab: alert.category === 'crash' ? 'crashes' : 'tickets',
                              schoolId: alert.schoolId,
                            }),
                          );
                        } else {
                          dispatch(setActiveTab(alert.targetTab));
                        }
                      }}
                    >
                      Inspect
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

          <div className="sa-subcard" style={{ marginTop: 10 }}>
            <strong style={{ fontSize: 13 }}>User Adoption by School</strong>
            <div className="sa-bar-list" style={{ marginTop: 8 }}>
              {(adoption.perSchoolAdoption || []).slice(0, 6).map((row) => (
                <BarRow
                  key={row.id}
                  label={`${row.name} (${row.code})`}
                  count={row.total_users}
                  max={maxSchoolUsers}
                  rightText={`${row.total_users} users`}
                  tone={row.license_status === 'active' ? 'ok' : 'warn'}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
