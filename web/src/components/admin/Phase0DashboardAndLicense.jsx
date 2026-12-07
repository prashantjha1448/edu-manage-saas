import { useState } from 'react';
import {
  Activity,
  BookOpen,
  Calendar,
  CreditCard,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { EmptyState, SectionHeader, SkeletonRows, StatCard, StatusPill } from './AdminUiPrimitives.jsx';

export function LicenseBlockedView({ schoolId, license }) {
  const { pushToast } = useToast();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [sending, setSending] = useState(false);

  const ticketsQuery = useAdminQuery(() => adminErpApi.getSupportTickets(schoolId), [schoolId]);

  async function submitTicket(e) {
    e.preventDefault();
    setSending(true);
    try {
      await adminErpApi.createSupportTicket(schoolId, {
        subject,
        description,
        category: 'billing',
        priority: 'high',
      });
      pushToast('Support request submitted to platform team.');
      setSubject('');
      setDescription('');
      await ticketsQuery.reload();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setSending(false);
    }
  }

  return (
    <div>
      <SectionHeader
        title="Subscription & License Guard"
        subtitle="Access to ERP modules is paused until your school subscription is restored."
      />
      <div className="apple-card" style={{ borderColor: 'rgba(220, 38, 38, 0.35)', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-start' }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(239, 68, 68, 0.14)',
              color: '#dc2626',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Lock size={20} aria-hidden="true" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '1.05rem' }}>
                Plan: {license?.planName || 'Standard'}
              </strong>
              <StatusPill status={license?.status || 'locked'} />
            </div>
            <p style={{ margin: '0.35rem 0 0', color: 'var(--apple-text-secondary)' }}>
              {license?.message ||
                'Your school subscription plan has expired or been locked. Contact platform support below to renew.'}
            </p>
          </div>
        </div>
      </div>

      <div className="apple-grid-2">
        <form className="apple-card" onSubmit={submitTicket} style={{ display: 'grid', gap: '0.75rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem', fontFamily: 'var(--apple-font)' }}>
            <LifeBuoy size={16} aria-hidden="true" /> Contact Platform Support
          </h2>
          <div className="apple-field">
            <label htmlFor="lic-subject">Subject</label>
            <input
              id="lic-subject"
              className="apple-input"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Renew annual subscription"
            />
          </div>
          <div className="apple-field">
            <label htmlFor="lic-desc">Details</label>
            <textarea
              id="lic-desc"
              className="apple-textarea"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include payment reference or renewal request details..."
            />
          </div>
          <button type="submit" className="apple-btn apple-btn-primary" disabled={sending}>
            {sending ? 'Sending...' : 'Submit Support Request'}
          </button>
        </form>

        <div className="apple-card">
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', fontFamily: 'var(--apple-font)' }}>
            Recent Support Tickets
          </h2>
          {ticketsQuery.loading ? (
            <SkeletonRows rows={3} />
          ) : (
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {(ticketsQuery.data || []).slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  style={{
                    padding: '0.6rem 0.75rem',
                    borderRadius: 10,
                    background: 'var(--apple-surface-muted)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{t.subject}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>
                      #{t.ticket_number || t.id}
                    </div>
                  </div>
                  <StatusPill status={t.status} />
                </div>
              ))}
              {(!ticketsQuery.data || ticketsQuery.data.length === 0) && (
                <p style={{ margin: 0, color: 'var(--apple-text-secondary)', fontSize: '0.86rem' }}>
                  No support tickets yet.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const formatInr = (paise) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN')}`;

export default function Phase0DashboardAndLicense({ schoolId, meta }) {
  const [academicYearId, setAcademicYearId] = useState('');
  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const dashQuery = useAdminQuery(
    () =>
      adminErpApi.getDashboard(schoolId, {
        academicYearId: academicYearId || undefined,
        classId: classId || undefined,
        date: date || undefined,
      }),
    [schoolId, academicYearId, classId, date]
  );

  const data = dashQuery.data;
  const overview = data?.schoolOverview;
  const attendance = data?.attendanceOverview;
  const academic = data?.academicOverview;
  const finance = data?.financeOverview;
  const operations = data?.operationsOverview;
  const activity = data?.recentActivity;
  const filterOptions = data?.filterOptions || { academicYears: [], classes: [] };

  const activeRoleLabels =
    meta?.assignedRoles?.length > 0
      ? meta.assignedRoles.map((r) => r.name).join(', ')
      : (meta?.roles || ['School Admin']).join(', ');

  return (
    <div>
      <SectionHeader
        title={`${meta?.school?.name || 'School'} Dashboard`}
        subtitle={`Tenant #${schoolId} • ${meta?.school?.code || '—'} • Plan: ${meta?.license?.planName || 'Active'} • Role: ${activeRoleLabels}`}
        actions={
          <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => dashQuery.reload()}>
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </button>
        }
      />

      {meta?.license?.warningHeader && (
        <div
          className="apple-card"
          style={{
            borderColor: 'rgba(217, 119, 6, 0.45)',
            marginBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span>
            <strong>Subscription Notice ({meta.license.warningHeader}):</strong> Expires on{' '}
            {meta.license.expiresAt ? String(meta.license.expiresAt).slice(0, 10) : 'soon'}.
          </span>
          <StatusPill status={meta.license.status} />
        </div>
      )}

      {activity?.pendingAdminVerifications > 0 && meta?.permissions?.['rbac.verify_admin'] && (
        <div
          className="apple-card"
          style={{
            borderColor: 'rgba(37, 99, 235, 0.4)',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <ShieldAlert size={18} aria-hidden="true" />
          <span>
            <strong>{activity.pendingAdminVerifications} School Admin assignment(s)</strong> require Principal verification in Settings → User Management → Roles &amp; Permissions.
          </span>
        </div>
      )}

      <div
        className="apple-card"
        style={{
          marginBottom: '1rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
        }}
      >
        <div className="apple-field" style={{ margin: 0 }}>
          <label htmlFor="dash-ay">Academic Year</label>
          <select
            id="dash-ay"
            className="apple-select"
            value={academicYearId}
            onChange={(e) => setAcademicYearId(e.target.value)}
          >
            <option value="">All Academic Years</option>
            {filterOptions.academicYears.map((ay) => (
              <option key={ay.id} value={String(ay.id)}>
                {ay.name} {ay.is_current ? '(Current)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="apple-field" style={{ margin: 0 }}>
          <label htmlFor="dash-class">Class</label>
          <select
            id="dash-class"
            className="apple-select"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
          >
            <option value="">All Classes</option>
            {filterOptions.classes.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="apple-field" style={{ margin: 0 }}>
          <label htmlFor="dash-date">Date</label>
          <input
            id="dash-date"
            type="date"
            className="apple-input"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>

      {dashQuery.error && !data && (
        <div className="apple-card">
          <div className="alert alert-error" role="alert">
            {dashQuery.error}
          </div>
        </div>
      )}

      {dashQuery.loading && !data ? (
        <SkeletonRows rows={5} />
      ) : !data ? (
        <EmptyState
          icon={LayoutDashboard}
          title="No dashboard records yet"
          description="Create classes, admit students, mark attendance, or record fees to populate live metrics."
        />
      ) : (
        <div style={{ display: 'grid', gap: '1.1rem' }}>
          {/* School Overview */}
          <div className="apple-grid-stats">
            <StatCard
              label="Active Students"
              value={overview?.activeStudents ?? 0}
              hint={`${overview?.totalStudents ?? 0} total enrolled`}
            />
            <StatCard
              label="Teaching Faculty"
              value={overview?.activeTeachers ?? 0}
              hint="Active teachers"
            />
            <StatCard
              label="Campus Staff"
              value={overview?.activeStaff ?? 0}
              hint="Guards, drivers & office"
            />
            <StatCard
              label="Classes & Sections"
              value={`${overview?.activeClasses ?? 0} / ${overview?.activeSections ?? 0}`}
              hint="Active academic units"
            />
            {overview?.openEnquiries !== null && overview?.openEnquiries !== undefined && (
              <StatCard
                label="Admissions Pipeline"
                value={overview?.pendingAdmissions ?? 0}
                hint={`${overview.openEnquiries} open enquiries`}
              />
            )}
          </div>

          <div className="apple-grid-2">
            {/* Attendance Overview */}
            {attendance && (
              <div className="apple-card">
                <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.02rem', fontFamily: 'var(--apple-font)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Calendar size={16} aria-hidden="true" /> Attendance Overview ({attendance.date})
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.6rem' }}>
                  <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Students Present</div>
                    <strong style={{ fontSize: '1.25rem' }}>{attendance.students?.present ?? 0}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>
                      {attendance.students?.absent ?? 0} absent • {attendance.students?.late ?? 0} late
                    </div>
                  </div>
                  <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Staff Present</div>
                    <strong style={{ fontSize: '1.25rem' }}>{attendance.employees?.present ?? 0}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>
                      {attendance.employees?.absent ?? 0} absent • {attendance.employees?.total_marked ?? 0} marked
                    </div>
                  </div>
                  <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Pending Leaves</div>
                    <strong style={{ fontSize: '1.25rem' }}>{attendance.pendingLeaves ?? 0}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>Awaiting review</div>
                  </div>
                </div>
              </div>
            )}

            {/* Finance Overview (strictly hidden unless plan + role permit) */}
            {finance && (
              <div className="apple-card">
                <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.02rem', fontFamily: 'var(--apple-font)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CreditCard size={16} aria-hidden="true" /> Finance Overview
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.6rem' }}>
                  <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Total Collected</div>
                    <strong style={{ fontSize: '1.2rem' }}>{formatInr(finance.collectedPaise)}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>
                      Selected day: {formatInr(finance.todayCollectedPaise)}
                    </div>
                  </div>
                  <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Pending Dues</div>
                    <strong style={{ fontSize: '1.2rem' }}>{formatInr(finance.pendingPaise)}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>
                      {finance.openInvoices ?? 0} open invoices • Expenses {formatInr(finance.totalExpensesPaise)}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="apple-grid-2">
            {/* Academic Overview */}
            {academic && (
              <div className="apple-card">
                <h2 style={{ margin: '0 0 0.7rem', fontSize: '1.02rem', fontFamily: 'var(--apple-font)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <BookOpen size={16} aria-hidden="true" /> Academic Overview
                </h2>
                <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginBottom: '0.65rem', fontSize: '0.86rem' }}>
                  <span><strong>{academic.mappedSubjectsCount}</strong> class-subject mappings</span>
                  <span><strong>{academic.marksEnteredCount}</strong> marks recorded</span>
                </div>
                {academic.recentExams?.length > 0 ? (
                  <div style={{ display: 'grid', gap: '0.45rem' }}>
                    {academic.recentExams.map((ex) => (
                      <div
                        key={ex.id}
                        style={{
                          padding: '0.5rem 0.7rem',
                          borderRadius: 9,
                          background: 'var(--apple-surface-muted)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{ex.name}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--apple-text-secondary)' }}>
                            {ex.exam_type} • {String(ex.start_date).slice(0, 10)}
                          </div>
                        </div>
                        <StatusPill status={ex.is_published ? 'active' : 'pending'} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--apple-text-secondary)' }}>
                    No examinations scheduled for the selected filter yet.
                  </p>
                )}
              </div>
            )}

            {/* Operations Overview */}
            {operations && (operations.library || operations.transport || operations.inventory || operations.noticesCount !== null) && (
              <div className="apple-card">
                <h2 style={{ margin: '0 0 0.7rem', fontSize: '1.02rem', fontFamily: 'var(--apple-font)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Users size={16} aria-hidden="true" /> Campus Operations
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.6rem' }}>
                  {operations.library && (
                    <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                      <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Library</div>
                      <strong>{operations.library.total_titles ?? 0} titles</strong>
                      <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>
                        {operations.library.active_issues ?? 0} issued • {operations.library.overdue_issues ?? 0} overdue
                      </div>
                    </div>
                  )}
                  {operations.transport && (
                    <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                      <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Transport</div>
                      <strong>{operations.transport.active_routes ?? 0} routes</strong>
                      <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>Active bus routes</div>
                    </div>
                  )}
                  {operations.inventory && (
                    <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                      <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Inventory</div>
                      <strong>{operations.inventory.total_items ?? 0} items</strong>
                      <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>
                        {operations.inventory.low_stock_items ?? 0} low stock
                      </div>
                    </div>
                  )}
                  {operations.noticesCount !== null && (
                    <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--apple-surface-muted)' }}>
                      <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>Notices</div>
                      <strong>{operations.noticesCount} published</strong>
                      <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)' }}>School announcements</div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Recent Activity & Security */}
          <div className="apple-card">
            <h2 style={{ margin: '0 0 0.7rem', fontSize: '1.02rem', fontFamily: 'var(--apple-font)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Activity size={16} aria-hidden="true" /> Recent Activity &amp; Security Events
            </h2>
            {(activity?.auditEvents || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--apple-text-secondary)' }}>
                No audit events recorded for this school yet.
              </p>
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Recent audit activity">
                <table className="apple-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Actor</th>
                      <th>Action</th>
                      <th>Entity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activity.auditEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td>{String(ev.created_at).slice(0, 19).replace('T', ' ')}</td>
                        <td>{ev.actor_name || 'System'}</td>
                        <td><strong>{ev.action}</strong></td>
                        <td>{ev.entity_type} #{ev.entity_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
