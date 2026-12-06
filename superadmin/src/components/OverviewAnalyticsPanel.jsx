import { useDispatch } from 'react-redux';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CreditCard,
  RefreshCw,
  Ticket,
  Users,
} from 'lucide-react';
import { setActiveTab, setSelectedSchoolId } from '../store/authSlice.js';
import {
  formatApiError,
  useGetAnalyticsOverviewQuery,
  useGetPlatformErrorsQuery,
  useGetTicketsQuery,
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
  const { data: openTickets = [] } = useGetTicketsQuery({ status: 'open' });
  const { data: recentErrors = [] } = useGetPlatformErrorsQuery({});

  if (error) {
    return (
      <div className="sa-banner error" role="alert">
        {formatApiError(error, 'Unable to load analytics overview (run migration 031 if not applied yet).')}
      </div>
    );
  }

  const schoolsSummary = data?.schoolsSummary || {
    totalSchools: schools.length,
    activeSchools: schools.filter((s) => s.license_status === 'active').length,
    inactiveSchools: schools.filter((s) => s.license_status !== 'active').length,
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
    totalErrors: 0,
  };
  const billing = data?.billingSummary || {
    totalRevenuePaise: 0,
    monthRevenuePaise: 0,
    overdueDueCount: 0,
    dueSoonCount: 0,
    byPaymentMode: [],
  };

  const maxSchoolUsers = Math.max(
    1,
    ...(adoption.perSchoolAdoption || []).map((item) => Number(item.total_users || 0)),
  );
  const maxPaymentTotal = Math.max(
    1,
    ...(billing.byPaymentMode || []).map((item) => Number(item.totalPaise || 0)),
  );

  const serverCrashesOnly = recentErrors.filter((ev) => Number(ev.status_code) >= 500).slice(0, 6);
  const dueSchools = schools.filter((s) => s.next_due_at).slice(0, 6);

  return (
    <section aria-label="Platform Overview and Analytics">
      <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Platform Executive Dashboard</h2>
          <p className="sa-muted" style={{ margin: '3px 0 0' }}>
            Live tenant status, software user adoption, payment modes, open school tickets, and server crash health.
          </p>
        </div>
        <button type="button" className="sa-btn" onClick={refetch} disabled={isFetching}>
          <RefreshCw size={15} aria-hidden="true" />
          {isFetching ? 'Refreshing…' : 'Refresh Overview'}
        </button>
      </div>

      <div className="sa-grid" style={{ marginBottom: 16 }}>
        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <Building2 size={15} aria-hidden="true" />
            <span>Schools (Active / Inactive)</span>
          </div>
          <strong>
            {schoolsSummary.totalSchools} ({schoolsSummary.activeSchools} / {schoolsSummary.inactiveSchools})
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            Active: {schoolsSummary.activeSchools} · Inactive/Restricted: {schoolsSummary.inactiveSchools}
          </div>
        </div>

        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <Users size={15} aria-hidden="true" />
            <span>Total People Using Software</span>
          </div>
          <strong>{adoption.totalRegisteredUsers}</strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            {adoption.totalStudents} Students · {adoption.totalTeachers} Teachers · {adoption.totalParents} Parents · {adoption.totalSchoolAdmins} Admins
          </div>
        </div>

        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <CreditCard size={15} aria-hidden="true" />
            <span>Revenue Collected (Total / Month)</span>
          </div>
          <strong>{formatInr(billing.totalRevenuePaise)}</strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            This month: {formatInr(billing.monthRevenuePaise)} · Overdue due: {billing.overdueDueCount}
          </div>
        </div>

        <div className="sa-kpi">
          <div className="sa-actions sa-muted">
            <Ticket size={15} aria-hidden="true" />
            <span>Open Tickets &amp; 24h Crashes</span>
          </div>
          <strong>
            {tickets.openCount + tickets.inProgressCount} Tickets · {crashes.crashes24h} Crashes
          </strong>
          <div className="sa-muted" style={{ marginTop: 4 }}>
            Critical open: {tickets.criticalOpenCount} · Total 5xx crashes: {crashes.serverCrashes5xx}
          </div>
        </div>
      </div>

      <div className="sa-two-col">
        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <BarChart3 size={17} aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>School License Status Breakdown</h3>
            </div>
            <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('schools'))}>
              Manage Schools
            </button>
          </div>
          <div className="sa-bar-list">
            <BarRow label="Active" count={schoolsSummary.byStatus?.active || 0} max={schoolsSummary.totalSchools} tone="ok" />
            <BarRow label="Grace" count={schoolsSummary.byStatus?.grace || 0} max={schoolsSummary.totalSchools} tone="warn" />
            <BarRow label="Limited" count={schoolsSummary.byStatus?.limited || 0} max={schoolsSummary.totalSchools} tone="warn" />
            <BarRow label="Expired" count={schoolsSummary.byStatus?.expired || 0} max={schoolsSummary.totalSchools} tone="danger" />
            <BarRow label="Locked" count={schoolsSummary.byStatus?.locked || 0} max={schoolsSummary.totalSchools} tone="danger" />
            <BarRow label="Unassigned" count={schoolsSummary.byStatus?.unassigned || 0} max={schoolsSummary.totalSchools} />
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <Users size={17} aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>Software Adoption by School</h3>
            </div>
            <span className="sa-muted">Active user accounts</span>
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
                  rightText={`${row.total_users} users (${row.students}S · ${row.teachers}T · ${row.staff}St)`}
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
            <h3 style={{ margin: 0, fontSize: 16 }}>Payment Modes &amp; Upcoming Dues</h3>
            <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('billing'))}>
              Billing Ledger
            </button>
          </div>
          <div className="sa-bar-list" style={{ marginBottom: 14 }}>
            {billing.byPaymentMode.length === 0 ? (
              <p className="sa-muted" style={{ margin: 0 }}>No paid purchases recorded yet.</p>
            ) : (
              billing.byPaymentMode.map((m) => (
                <BarRow
                  key={m.paymentMode}
                  label={`${paymentModeLabel(m.paymentMode)} (${m.count} txns)`}
                  count={m.totalPaise}
                  max={maxPaymentTotal}
                  rightText={formatInr(m.totalPaise)}
                  tone="ok"
                />
              ))
            )}
          </div>
          {dueSchools.length > 0 && (
            <div className="sa-subcard">
              <strong style={{ fontSize: 13 }}>Next Due Schedule ({billing.dueSoonCount} due in 14d)</strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {dueSchools.map((s) => (
                  <li key={s.id}>
                    {s.name} ({s.code}): {formatDateTime(s.next_due_at)} · {formatInr(s.next_due_amount_paise)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="sa-actions">
              <AlertTriangle size={17} aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>Recent Open Tickets &amp; Server Crashes</h3>
            </div>
            <button type="button" className="sa-btn" onClick={() => dispatch(setActiveTab('tickets'))}>
              Tickets &amp; Crashes
            </button>
          </div>

          <div className="sa-subcard" style={{ marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>Open School Tickets ({openTickets.length})</strong>
            {openTickets.length === 0 ? (
              <div className="sa-muted" style={{ marginTop: 4 }}>No open tickets raised by schools right now.</div>
            ) : (
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {openTickets.slice(0, 4).map((t) => (
                  <li key={t.id} style={{ marginBottom: 4 }}>
                    <span className={`sa-badge ${statusTone(t.priority)}`}>{t.priority}</span>{' '}
                    <strong>{t.school_code}:</strong> {t.subject}{' '}
                    <button
                      type="button"
                      className="sa-btn"
                      style={{ minHeight: 26, padding: '2px 10px', fontSize: 12 }}
                      onClick={() => {
                        dispatch(setSelectedSchoolId(t.school_id));
                        dispatch(setActiveTab('schools'));
                      }}
                    >
                      School
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="sa-subcard">
            <strong style={{ fontSize: 13 }}>Recent Server Crashes (HTTP 5xx: {crashes.serverCrashes5xx})</strong>
            {serverCrashesOnly.length === 0 ? (
              <div className="sa-muted" style={{ marginTop: 4 }}>No 5xx server crashes logged — systems healthy.</div>
            ) : (
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {serverCrashesOnly.map((ev) => (
                  <li key={ev.id}>
                    <span className="sa-badge danger">{ev.status_code}</span>{' '}
                    <strong>{ev.school_code || 'Platform'}</strong> — <code>{ev.method} {ev.route}</code>: {ev.message}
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
