import { useEffect, useState } from 'react';
import { Bell, KeyRound, Lock, Megaphone, Plus, RefreshCw, Settings, ShieldAlert, Users } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog.jsx';
import {
  formatApiError,
  useCreateAnnouncementMutation,
  useCreatePlatformStaffMutation,
  useGetAnnouncementsQuery,
  useGetPlatformSettingsQuery,
  useGetPlatformStaffQuery,
  useGetSecurityOverviewQuery,
  useResetPlatformStaff2faMutation,
  useUpdateAnnouncementMutation,
  useUpdatePlatformSettingsMutation,
  useUpdatePlatformStaffMutation,
} from '../store/platformApi.js';
import { compactObject, formatDateTime, statusTone, toIsoOrUndefined } from '../utils/formatters.js';

const PLATFORM_ROLE_LABELS = {
  owner: 'Platform Owner',
  super_admin: 'Super Admin',
  verification_manager: 'Verification Manager',
  billing_manager: 'Billing Manager',
  support_manager: 'Support Manager',
  technical_admin: 'Technical Admin',
};

export function AnnouncementsPanel({ schools = [] }) {
  const { data: announcements = [], isFetching, error, refetch } = useGetAnnouncementsQuery();
  const [createAnnouncement, { isLoading: creating }] = useCreateAnnouncementMutation();
  const [updateAnnouncement, { isLoading: updating }] = useUpdateAnnouncementMutation();

  const [showForm, setShowForm] = useState(false);
  const [banner, setBanner] = useState(null);
  const [confirmToggle, setConfirmToggle] = useState(null);
  const [form, setForm] = useState({
    title: '',
    body: '',
    severity: 'info',
    targetScope: 'all_schools',
    targetSchoolIds: [],
    endsAt: '',
    isPublished: true,
  });

  async function handleCreate(event) {
    event.preventDefault();
    setBanner(null);
    try {
      await createAnnouncement({
        title: form.title.trim(),
        body: form.body.trim(),
        severity: form.severity,
        targetScope: form.targetScope,
        targetSchoolIds:
          form.targetScope === 'specific_schools'
            ? form.targetSchoolIds.map((id) => Number(id))
            : [],
        ...(form.endsAt ? { endsAt: toIsoOrUndefined(form.endsAt) } : {}),
        isPublished: Boolean(form.isPublished),
      }).unwrap();
      setBanner({ type: 'ok', text: `Announcement "${form.title}" published.` });
      setShowForm(false);
      setForm({
        title: '',
        body: '',
        severity: 'info',
        targetScope: 'all_schools',
        targetSchoolIds: [],
        endsAt: '',
        isPublished: true,
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function confirmStatusChange(reason) {
    if (!confirmToggle) return;
    const item = confirmToggle;
    setConfirmToggle(null);
    setBanner(null);
    try {
      await updateAnnouncement({
        announcementId: item.id,
        isPublished: !item.is_published,
        reason,
      }).unwrap();
      setBanner({
        type: 'ok',
        text: `Announcement "${item.title}" ${item.is_published ? 'unpublished' : 'republished'}.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  return (
    <div className="sa-card">
      {banner && <div className={`sa-banner ${banner.type}`} role="status">{banner.text}</div>}
      {error && <div className="sa-banner error" role="alert">{formatApiError(error)}</div>}

      <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 19 }}>
            <Megaphone size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            Platform-Wide Announcements
          </h2>
          <p className="sa-muted" style={{ margin: '4px 0 0' }}>
            Broadcast scheduled maintenance notices, release notes, or urgent alerts to all or selected school portals.
          </p>
        </div>
        <div className="sa-actions">
          <button type="button" className="sa-btn" onClick={refetch} disabled={isFetching}>
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            className="sa-btn primary"
            onClick={() => setShowForm((v) => !v)}
          >
            <Plus size={15} aria-hidden="true" />
            {showForm ? 'Close' : 'New Announcement'}
          </button>
        </div>
      </div>

      {showForm && (
        <form className="sa-form sa-subcard" onSubmit={handleCreate} style={{ marginBottom: 16 }}>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="ann-title">Title *</label>
              <input id="ann-title" required minLength={3} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="ann-sev">Severity</label>
              <select id="ann-sev" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
                <option value="info">Info</option>
                <option value="release">Release Update</option>
                <option value="warning">Warning</option>
                <option value="maintenance">Scheduled Maintenance</option>
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="ann-scope">Audience Scope</label>
              <select id="ann-scope" value={form.targetScope} onChange={(e) => setForm({ ...form, targetScope: e.target.value })}>
                <option value="all_schools">All Schools</option>
                <option value="active_schools">Active / Trial / Grace Licenses Only</option>
                <option value="specific_schools">Specific Selected Schools</option>
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="ann-end">Ends At (optional)</label>
              <input id="ann-end" type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
            </div>
          </div>

          {form.targetScope === 'specific_schools' && (
            <div className="sa-field">
              <label htmlFor="ann-schools">Target Schools (Ctrl/Cmd + click multiple)</label>
              <select
                id="ann-schools"
                multiple
                value={form.targetSchoolIds}
                onChange={(e) =>
                  setForm({
                    ...form,
                    targetSchoolIds: Array.from(e.target.selectedOptions, (opt) => opt.value),
                  })
                }
                style={{ minHeight: 90 }}
              >
                {schools.map((s) => (
                  <option key={s.id} value={String(s.id)}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>
          )}

          <div className="sa-field">
            <label htmlFor="ann-body">Message *</label>
            <textarea id="ann-body" rows={3} required minLength={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          </div>

          <label className="sa-check">
            <input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} />
            <span>Publish immediately to matching school portals</span>
          </label>

          <div className="sa-actions">
            <button type="submit" className="sa-btn primary" disabled={creating}>Publish Announcement</button>
          </div>
        </form>
      )}

      <div className="sa-table-wrap">
        <table className="sa-table">
          <thead>
            <tr>
              <th>Announcement</th>
              <th>Severity</th>
              <th>Scope</th>
              <th>Window</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {announcements.length === 0 ? (
              <tr><td colSpan={6} className="sa-muted">No announcements created yet.</td></tr>
            ) : (
              announcements.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{a.title}</strong>
                    <div className="sa-muted" style={{ fontSize: 12.5 }}>{a.body}</div>
                  </td>
                  <td><span className={`sa-badge ${statusTone(a.severity)}`}>{a.severity}</span></td>
                  <td>{a.target_scope}</td>
                  <td>
                    <div>Start: {formatDateTime(a.starts_at)}</div>
                    <div className="sa-muted">End: {formatDateTime(a.ends_at)}</div>
                  </td>
                  <td><span className={`sa-badge ${a.is_published ? 'ok' : 'warn'}`}>{a.is_published ? 'published' : 'draft/archived'}</span></td>
                  <td>
                    <button
                      type="button"
                      className="sa-btn"
                      disabled={updating}
                      onClick={() => setConfirmToggle(a)}
                    >
                      {a.is_published ? 'Unpublish' : 'Republish'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle ? `${confirmToggle.is_published ? 'Unpublish' : 'Republish'} "${confirmToggle.title}"?` : ''}
        description="Updates live broadcast visibility across matching school admin portals."
        confirmLabel="Confirm & Audit"
        withReason
        minReasonLength={3}
        defaultReason={confirmToggle?.is_published ? 'Announcement notice ended' : 'Republishing broadcast'}
        onConfirm={confirmStatusChange}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
}

export function PlatformStaffRbacPanel({ currentAdmin }) {
  const { data: staff = [], isFetching, error, refetch } = useGetPlatformStaffQuery();
  const [createStaff, { isLoading: creating }] = useCreatePlatformStaffMutation();
  const [updateStaff, { isLoading: updating }] = useUpdatePlatformStaffMutation();
  const [resetStaff2fa, { isLoading: resetting2fa }] = useResetPlatformStaff2faMutation();

  const [showCreate, setShowCreate] = useState(false);
  const [banner, setBanner] = useState(null);
  const [actionConfirm, setActionConfirm] = useState(null);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'support_manager',
  });

  async function handleCreate(event) {
    event.preventDefault();
    setBanner(null);
    try {
      await createStaff({
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        password: createForm.password,
        role: createForm.role,
      }).unwrap();
      setBanner({
        type: 'ok',
        text: `Created platform staff account for ${createForm.email} (${PLATFORM_ROLE_LABELS[createForm.role]}). Mandatory TOTP enrollment runs on first sign-in.`,
      });
      setShowCreate(false);
      setCreateForm({ name: '', email: '', password: '', role: 'support_manager' });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function confirmStaffAction(reason) {
    if (!actionConfirm) return;
    const cfg = actionConfirm;
    setActionConfirm(null);
    setBanner(null);
    try {
      if (cfg.kind === 'update_role') {
        await updateStaff({ adminId: cfg.member.id, role: cfg.role, reason }).unwrap();
        setBanner({ type: 'ok', text: `Updated ${cfg.member.name}'s role to ${cfg.role}. Sessions revoked.` });
      } else if (cfg.kind === 'toggle_active') {
        await updateStaff({ adminId: cfg.member.id, isActive: !cfg.member.is_active, reason }).unwrap();
        setBanner({
          type: 'ok',
          text: `${cfg.member.name} ${cfg.member.is_active ? 'deactivated' : 'reactivated'} cleanly.`,
        });
      } else if (cfg.kind === 'reset_2fa') {
        await resetStaff2fa({ adminId: cfg.member.id, reason }).unwrap();
        setBanner({ type: 'ok', text: `Reset TOTP 2FA for ${cfg.member.name}.` });
      }
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  const busy = creating || updating || resetting2fa;

  return (
    <div className="sa-card">
      {banner && <div className={`sa-banner ${banner.type}`} role="status">{banner.text}</div>}
      {error && <div className="sa-banner error" role="alert">{formatApiError(error)}</div>}

      <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 19 }}>
            <Users size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            Platform Staff &amp; Role-Based Access Control (RBAC)
          </h2>
          <p className="sa-muted" style={{ margin: '4px 0 0' }}>
            Signed in as <strong>{currentAdmin?.name}</strong> ({PLATFORM_ROLE_LABELS[currentAdmin?.role || 'owner'] || currentAdmin?.role})
          </p>
        </div>
        <div className="sa-actions">
          <button type="button" className="sa-btn" onClick={refetch} disabled={isFetching}>
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </button>
          <button type="button" className="sa-btn primary" onClick={() => setShowCreate((v) => !v)} disabled={busy}>
            <Plus size={15} aria-hidden="true" />
            {showCreate ? 'Close' : 'Add Platform Staff'}
          </button>
        </div>
      </div>

      {showCreate && (
        <form className="sa-form sa-subcard" onSubmit={handleCreate} style={{ marginBottom: 16 }}>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="stf-name">Full Name *</label>
              <input id="stf-name" required value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="stf-email">Work Email *</label>
              <input id="stf-email" type="email" required value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="stf-pw">Initial Password (min 8 chars) *</label>
              <input id="stf-pw" type="password" required minLength={8} maxLength={72} value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="stf-role">Platform Role *</label>
              <select id="stf-role" value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })}>
                {Object.entries(PLATFORM_ROLE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </div>
          </div>
          <button type="submit" className="sa-btn primary" disabled={busy}>Create Staff Member</button>
        </form>
      )}

      <div className="sa-table-wrap">
        <table className="sa-table">
          <thead>
            <tr>
              <th>Staff Member</th>
              <th>Role</th>
              <th>TOTP 2FA</th>
              <th>Last Login</th>
              <th>Status</th>
              <th>Governance Actions</th>
            </tr>
          </thead>
          <tbody>
            {staff.length === 0 ? (
              <tr><td colSpan={6} className="sa-muted">{isFetching ? 'Loading staff directory…' : 'No platform staff rows loaded.'}</td></tr>
            ) : (
              staff.map((m) => {
                const isSelf = Number(m.id) === Number(currentAdmin?.id);
                return (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.name}</strong> {isSelf && <span className="sa-badge">You</span>}
                      <div className="sa-muted">{m.email}</div>
                    </td>
                    <td>
                      <select
                        aria-label={`Change role for ${m.name}`}
                        value={m.role || 'owner'}
                        disabled={busy || isSelf}
                        onChange={(e) =>
                          setActionConfirm({
                            kind: 'update_role',
                            member: m,
                            role: e.target.value,
                            title: `Change ${m.name}'s role to ${e.target.value}?`,
                            description: 'Existing refresh tokens for this staff account will be revoked immediately.',
                            defaultReason: 'Updated platform staff responsibility',
                          })
                        }
                      >
                        {Object.entries(PLATFORM_ROLE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>{label}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <span className={`sa-badge ${m.totp_configured ? 'ok' : 'warn'}`}>
                        {m.totp_configured ? 'TOTP Enrolled' : 'First-Login Setup'}
                      </span>
                    </td>
                    <td>{formatDateTime(m.last_login_at)}</td>
                    <td>
                      <span className={`sa-badge ${m.is_active ? 'ok' : 'danger'}`}>
                        {m.is_active ? 'active' : 'inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="sa-actions">
                        <button
                          type="button"
                          className="sa-btn"
                          disabled={busy || isSelf}
                          onClick={() =>
                            setActionConfirm({
                              kind: 'toggle_active',
                              member: m,
                              title: `${m.is_active ? 'Deactivate' : 'Reactivate'} ${m.name}?`,
                              description: 'Deactivation immediately revokes all active platform sessions.',
                              tone: m.is_active ? 'danger' : 'primary',
                              defaultReason: m.is_active ? 'Staff offboarding / suspension' : 'Staff access restored',
                            })
                          }
                        >
                          {m.is_active ? 'Deactivate' : 'Reactivate'}
                        </button>
                        <button
                          type="button"
                          className="sa-btn danger"
                          disabled={busy}
                          onClick={() =>
                            setActionConfirm({
                              kind: 'reset_2fa',
                              member: m,
                              title: `Reset TOTP 2FA for ${m.name}?`,
                              description: 'Clears current authenticator key and revokes active sessions so fresh enrollment happens on next sign-in.',
                              tone: 'danger',
                              defaultReason: 'Lost authenticator device verified',
                            })
                          }
                        >
                          Reset 2FA
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(actionConfirm)}
        title={actionConfirm?.title || ''}
        description={actionConfirm?.description || ''}
        confirmLabel="Confirm & Audit"
        tone={actionConfirm?.tone || 'primary'}
        withReason
        minReasonLength={5}
        reasonLabel="Mandatory Audit Reason (min 5 chars)"
        defaultReason={actionConfirm?.defaultReason || ''}
        onConfirm={confirmStaffAction}
        onCancel={() => setActionConfirm(null)}
      />
    </div>
  );
}

export function SecurityAuditCenterPanel({ schools = [] }) {
  const [schoolFilter, setSchoolFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const { data, isFetching, error, refetch } = useGetSecurityOverviewQuery({
    schoolId: schoolFilter,
    action: actionFilter,
    limit: 50,
  });

  const summary = data?.summary || {};
  const auditLogs = data?.platformAuditLogs || [];
  const recoveryLogs = data?.adminRecoveryLogs || [];
  const sessions = data?.activePlatformSessions || [];

  return (
    <div className="sa-stack">
      {error && <div className="sa-banner error" role="alert">{formatApiError(error)}</div>}

      <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>
              <ShieldAlert size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Security Audit Center
            </h2>
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Environment: <code>{summary.nodeEnv || 'development'}</code> · Dev 2FA Bypass:{' '}
              <strong>{summary.devBypassAllowed ? 'Active (Dev Only)' : 'Blocked / Enforced TOTP'}</strong>
            </p>
          </div>
          <button type="button" className="sa-btn" onClick={refetch} disabled={isFetching}>
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </button>
        </div>

        <div className="sa-grid" style={{ marginBottom: 16 }}>
          <div className="sa-kpi"><span className="sa-muted">Active Platform Staff</span><strong>{summary.active_staff_count ?? 0}</strong></div>
          <div className="sa-kpi"><span className="sa-muted">TOTP Enrolled Staff</span><strong>{summary.totp_configured_count ?? 0}</strong></div>
          <div className="sa-kpi"><span className="sa-muted">Active Platform Sessions</span><strong>{summary.active_platform_sessions_count ?? 0}</strong></div>
          <div className="sa-kpi"><span className="sa-muted">School Admins 2FA Active</span><strong>{summary.school_admins_2fa_enabled_count ?? 0}</strong></div>
          <div className="sa-kpi"><span className="sa-muted">24h 5xx Crashes</span><strong>{summary.crashes_24h_count ?? 0}</strong></div>
        </div>

        <h3 style={{ margin: '0 0 8px', fontSize: 15.5 }}>
          <KeyRound size={15} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
          Active Platform Sessions ({sessions.length})
        </h3>
        <div className="sa-table-wrap" style={{ marginBottom: 18 }}>
          <table className="sa-table">
            <thead>
              <tr>
                <th>Admin</th>
                <th>Role</th>
                <th>IP / Agent</th>
                <th>Created / Expires</th>
              </tr>
            </thead>
            <tbody>
              {sessions.length === 0 ? (
                <tr><td colSpan={4} className="sa-muted">No active platform refresh sessions.</td></tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong><div className="sa-muted">{s.email}</div></td>
                    <td>{s.role || 'owner'}</td>
                    <td><div>{s.ip_address || '—'}</div><div className="sa-muted" style={{ fontSize: 11.5 }}>{s.user_agent || '—'}</div></td>
                    <td><div>{formatDateTime(s.created_at)}</div><div className="sa-muted">Exp: {formatDateTime(s.expires_at)}</div></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontSize: 15.5 }}>Platform Audit Trail ({auditLogs.length})</h3>
          <div className="sa-actions">
            <select aria-label="Filter audit logs by school" value={schoolFilter} onChange={(e) => setSchoolFilter(e.target.value)}>
              <option value="">All Schools &amp; Core</option>
              {schools.map((s) => (
                <option key={s.id} value={String(s.id)}>{s.code}</option>
              ))}
            </select>
            <input
              aria-label="Filter by exact audit action"
              placeholder="action e.g. platform.staff_updated"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
            />
          </div>
        </div>
        <div className="sa-table-wrap" style={{ marginBottom: 18 }}>
          <table className="sa-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Actor</th>
                <th>Action / Scope</th>
                <th>Reason</th>
                <th>Snapshot</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr><td colSpan={5} className="sa-muted">No matching platform audit events.</td></tr>
              ) : (
                auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td>{formatDateTime(l.created_at)}</td>
                    <td><strong>{l.actor_name || 'System'}</strong><div className="sa-muted">{l.actor_role || 'owner'}</div></td>
                    <td>
                      <div className="sa-mono">{l.action}</div>
                      <div className="sa-muted">{l.school_name ? `${l.school_name} (${l.school_code})` : l.entity_type}</div>
                    </td>
                    <td>{l.reason || '—'}</td>
                    <td className="sa-mono" style={{ fontSize: 11.5 }}>
                      {l.before_state || l.after_state ? JSON.stringify({ before: l.before_state, after: l.after_state }) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <h3 style={{ margin: '0 0 8px', fontSize: 15.5 }}>
          <Bell size={15} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
          Recent Admin 2FA Recoveries &amp; Primary Transfers ({recoveryLogs.length})
        </h3>
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>When</th>
                <th>School</th>
                <th>Event</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {recoveryLogs.length === 0 ? (
                <tr><td colSpan={4} className="sa-muted">No recovery or transfer events logged yet.</td></tr>
              ) : (
                recoveryLogs.map((r) => (
                  <tr key={r.id}>
                    <td>{formatDateTime(r.created_at)}</td>
                    <td><strong>{r.school_name}</strong> ({r.school_code})</td>
                    <td><span className="sa-mono">{r.event_type}</span> ({r.revoked_sessions_count} sessions revoked)</td>
                    <td>{r.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function PlatformSettingsPanel() {
  const { data: settings, isFetching, error, refetch } = useGetPlatformSettingsQuery();
  const [updateSettings, { isLoading: saving }] = useUpdatePlatformSettingsMutation();

  const [banner, setBanner] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [form, setForm] = useState({
    platformLegalName: '',
    platformGstin: '',
    platformState: 'Bihar',
    supportEmail: '',
    emailFromName: '',
    emailFromAddress: '',
    otpExpiryMinutes: '10',
    passwordMinLength: '8',
    sessionAccessTtlMinutes: '15',
    sessionRefreshTtlDays: '7',
    auditRetentionDays: '365',
    errorRetentionDays: '90',
    maintenanceMode: false,
    maintenanceMessage: '',
    releaseFlagsText: '{}',
  });

  useEffect(() => {
    if (!settings) return;
    setForm({
      platformLegalName: settings.platform_legal_name || '',
      platformGstin: settings.platform_gstin || '',
      platformState: settings.platform_state || 'Bihar',
      supportEmail: settings.support_email || '',
      emailFromName: settings.email_from_name || '',
      emailFromAddress: settings.email_from_address || '',
      otpExpiryMinutes: String(settings.otp_expiry_minutes ?? 10),
      passwordMinLength: String(settings.password_min_length ?? 8),
      sessionAccessTtlMinutes: String(settings.session_access_ttl_minutes ?? 15),
      sessionRefreshTtlDays: String(settings.session_refresh_ttl_days ?? 7),
      auditRetentionDays: String(settings.audit_retention_days ?? 365),
      errorRetentionDays: String(settings.error_retention_days ?? 90),
      maintenanceMode: Boolean(settings.maintenance_mode),
      maintenanceMessage: settings.maintenance_message || '',
      releaseFlagsText: JSON.stringify(settings.release_flags || {}, null, 2),
    });
  }, [settings]);

  async function confirmSave(reason) {
    setConfirmOpen(false);
    setBanner(null);
    let parsedFlags = {};
    try {
      parsedFlags = JSON.parse(form.releaseFlagsText || '{}');
    } catch {
      setBanner({ type: 'error', text: 'Release flags must be valid JSON boolean map.' });
      return;
    }

    try {
      await updateSettings({
        ...compactObject({
          platformLegalName: form.platformLegalName,
          platformGstin: form.platformGstin,
          platformState: form.platformState,
          supportEmail: form.supportEmail,
          emailFromName: form.emailFromName,
          emailFromAddress: form.emailFromAddress,
        }),
        otpExpiryMinutes: Number(form.otpExpiryMinutes),
        passwordMinLength: Number(form.passwordMinLength),
        sessionAccessTtlMinutes: Number(form.sessionAccessTtlMinutes),
        sessionRefreshTtlDays: Number(form.sessionRefreshTtlDays),
        auditRetentionDays: Number(form.auditRetentionDays),
        errorRetentionDays: Number(form.errorRetentionDays),
        maintenanceMode: Boolean(form.maintenanceMode),
        maintenanceMessage: form.maintenanceMessage.trim(),
        releaseFlags: parsedFlags,
        reason,
      }).unwrap();
      setBanner({ type: 'ok', text: 'Platform configuration & retention policy updated and audited.' });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  return (
    <div className="sa-card">
      {banner && <div className={`sa-banner ${banner.type}`} role="status">{banner.text}</div>}
      {error && <div className="sa-banner error" role="alert">{formatApiError(error)}</div>}

      <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 19 }}>
            <Settings size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            Platform Settings, GST Identity, Retention &amp; Maintenance
          </h2>
          {settings?.updated_at && (
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Last updated {formatDateTime(settings.updated_at)}
              {settings.updated_by_name ? ` by ${settings.updated_by_name}` : ''}
            </p>
          )}
        </div>
        <button type="button" className="sa-btn" onClick={refetch} disabled={isFetching}>
          <RefreshCw size={14} aria-hidden="true" />
          Reload
        </button>
      </div>

      <form
        className="sa-form"
        onSubmit={(e) => {
          e.preventDefault();
          setConfirmOpen(true);
        }}
      >
        <div className="sa-form-row">
          <div className="sa-field">
            <label htmlFor="cfg-legal">Platform Legal Name (GST Invoices)</label>
            <input id="cfg-legal" required value={form.platformLegalName} onChange={(e) => setForm({ ...form, platformLegalName: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-gstin">Platform GSTIN</label>
            <input id="cfg-gstin" value={form.platformGstin} onChange={(e) => setForm({ ...form, platformGstin: e.target.value.toUpperCase() })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-state">Home State (CGST/SGST vs IGST)</label>
            <input id="cfg-state" required value={form.platformState} onChange={(e) => setForm({ ...form, platformState: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-sup">Support Contact Email</label>
            <input id="cfg-sup" type="email" required value={form.supportEmail} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} />
          </div>
        </div>

        <div className="sa-form-row">
          <div className="sa-field">
            <label htmlFor="cfg-fname">Email From Name</label>
            <input id="cfg-fname" required value={form.emailFromName} onChange={(e) => setForm({ ...form, emailFromName: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-faddr">Email From Address</label>
            <input id="cfg-faddr" type="email" required value={form.emailFromAddress} onChange={(e) => setForm({ ...form, emailFromAddress: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-otp">OTP Expiry (minutes)</label>
            <input id="cfg-otp" type="number" min={2} max={60} required value={form.otpExpiryMinutes} onChange={(e) => setForm({ ...form, otpExpiryMinutes: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-pwlen">Password Min Length</label>
            <input id="cfg-pwlen" type="number" min={8} max={32} required value={form.passwordMinLength} onChange={(e) => setForm({ ...form, passwordMinLength: e.target.value })} />
          </div>
        </div>

        <div className="sa-form-row">
          <div className="sa-field">
            <label htmlFor="cfg-acc">Access Token TTL (min)</label>
            <input id="cfg-acc" type="number" min={5} max={120} required value={form.sessionAccessTtlMinutes} onChange={(e) => setForm({ ...form, sessionAccessTtlMinutes: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-ref">Refresh Token TTL (days)</label>
            <input id="cfg-ref" type="number" min={1} max={90} required value={form.sessionRefreshTtlDays} onChange={(e) => setForm({ ...form, sessionRefreshTtlDays: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-audret">Audit Retention (days)</label>
            <input id="cfg-audret" type="number" min={30} max={3650} required value={form.auditRetentionDays} onChange={(e) => setForm({ ...form, auditRetentionDays: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-errret">Crash Log Retention (days)</label>
            <input id="cfg-errret" type="number" min={7} max={365} required value={form.errorRetentionDays} onChange={(e) => setForm({ ...form, errorRetentionDays: e.target.value })} />
          </div>
        </div>

        <label className="sa-check">
          <input type="checkbox" checked={form.maintenanceMode} onChange={(e) => setForm({ ...form, maintenanceMode: e.target.checked })} />
          <span><Lock size={14} aria-hidden="true" style={{ verticalAlign: 'text-bottom' }} /> Enable Scheduled Maintenance Flag</span>
        </label>

        <div className="sa-form-row">
          <div className="sa-field">
            <label htmlFor="cfg-maint">Maintenance Banner Message</label>
            <input id="cfg-maint" value={form.maintenanceMessage} onChange={(e) => setForm({ ...form, maintenanceMessage: e.target.value })} />
          </div>
          <div className="sa-field">
            <label htmlFor="cfg-flags">Global Release Flags (JSON boolean map)</label>
            <textarea id="cfg-flags" rows={2} className="sa-mono" value={form.releaseFlagsText} onChange={(e) => setForm({ ...form, releaseFlagsText: e.target.value })} />
          </div>
        </div>

        <button type="submit" className="sa-btn primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save Platform Configuration'}
        </button>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title="Save global platform configuration?"
        description="Updates GST billing state, OTP/session policy, retention windows, and feature flags with full audit logging."
        confirmLabel="Save Audited Settings"
        withReason
        minReasonLength={3}
        defaultReason="Updated platform security and retention configuration"
        onConfirm={confirmSave}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
