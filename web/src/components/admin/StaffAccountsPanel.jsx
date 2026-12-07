import { useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Eye,
  History,
  Laptop,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Shield,
  UserPlus,
  X,
} from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { EmptyState, SkeletonRows, StatusPill } from './AdminUiPrimitives.jsx';

const formatTs = (val) => (val ? String(val).slice(0, 19).replace('T', ' ') : 'Never');

export default function StaffAccountsPanel({ schoolId, permissions = {} }) {
  const { pushToast } = useToast();
  const canCreate = Boolean(permissions['rbac.roles.manage'] || permissions['settings.manage'] || permissions['people.manage']);
  const canSecurity = Boolean(permissions['security.sessions.manage'] || permissions['settings.manage'] || permissions['rbac.roles.manage']);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [detailTab, setDetailTab] = useState('profile');

  const [createForm, setCreateForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    employeeId: '',
    departmentId: '',
    roleIds: [],
  });
  const [creating, setCreating] = useState(false);

  const accountsQ = useAdminQuery(
    () => adminErpApi.listStaffAccounts(schoolId, { search: search || undefined, status: statusFilter || undefined }),
    [schoolId, search, statusFilter]
  );
  const catalogQ = useAdminQuery(() => adminErpApi.getRbacCatalog(schoolId), [schoolId]);
  const rolesQ = useAdminQuery(() => adminErpApi.listRbacRoles(schoolId), [schoolId]);

  const detailQ = useAdminQuery(
    () => adminErpApi.getStaffAccountDetail(schoolId, selectedUserId),
    [schoolId, selectedUserId],
    { enabled: Boolean(selectedUserId) }
  );
  const sessionsQ = useAdminQuery(
    () => adminErpApi.getStaffAccountSessions(schoolId, selectedUserId),
    [schoolId, selectedUserId],
    { enabled: Boolean(selectedUserId) && detailTab === 'sessions' }
  );
  const loginHistoryQ = useAdminQuery(
    () => adminErpApi.getStaffAccountLoginHistory(schoolId, selectedUserId),
    [schoolId, selectedUserId],
    { enabled: Boolean(selectedUserId) && detailTab === 'login_history' }
  );
  const activityQ = useAdminQuery(
    () => adminErpApi.getStaffAccountActivity(schoolId, selectedUserId),
    [schoolId, selectedUserId],
    { enabled: Boolean(selectedUserId) && detailTab === 'activity' }
  );

  const accounts = accountsQ.data || [];
  const customRolesEnabled = Boolean(catalogQ.data?.customRolesEnabled);
  const departments = catalogQ.data?.departments || [];
  const availableRoles = (rolesQ.data || []).filter((r) => r.is_active);

  const toggleRoleSelection = (roleId) => {
    const idNum = Number(roleId);
    setCreateForm((prev) => ({
      ...prev,
      roleIds: prev.roleIds.includes(idNum)
        ? prev.roleIds.filter((x) => x !== idNum)
        : [...prev.roleIds, idNum],
    }));
  };

  async function submitCreateAccount(e) {
    e.preventDefault();
    if (createForm.roleIds.length === 0) {
      pushToast('Select at least one role for this staff account.', { type: 'error' });
      return;
    }
    setCreating(true);
    try {
      await adminErpApi.createStaffAccount(schoolId, {
        fullName: createForm.fullName,
        email: createForm.email,
        mobile: createForm.mobile,
        employeeId: createForm.employeeId,
        departmentId: createForm.departmentId ? Number(createForm.departmentId) : null,
        roleIds: createForm.roleIds,
      });
      pushToast('Staff account created in invited status.');
      setShowCreateModal(false);
      setCreateForm({ fullName: '', email: '', mobile: '', employeeId: '', departmentId: '', roleIds: [] });
      await accountsQ.reload();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setCreating(false);
    }
  }

  async function runAction(fn, msg) {
    try {
      await fn();
      pushToast(msg);
      await accountsQ.reload();
      if (selectedUserId) {
        await Promise.all([
          detailQ.reload(),
          detailTab === 'sessions' ? sessionsQ.reload() : Promise.resolve(),
          detailTab === 'activity' ? activityQ.reload() : Promise.resolve(),
        ]);
      }
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <div className="apple-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            marginBottom: '0.85rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontFamily: 'var(--apple-font)' }}>
              Staff Accounts &amp; Security Control
            </h3>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--apple-text-secondary)' }}>
              Invite staff without passwords, inspect devices &amp; append-only login history, and revoke active sessions.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {canCreate && customRolesEnabled && (
              <button
                type="button"
                className="apple-btn apple-btn-primary apple-btn-sm"
                onClick={() => setShowCreateModal(true)}
              >
                <UserPlus size={14} aria-hidden="true" /> Create Staff Account
              </button>
            )}
            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => accountsQ.reload()}>
              <RefreshCw size={13} aria-hidden="true" /> Refresh
            </button>
          </div>
        </div>

        {!customRolesEnabled && (
          <div
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: 10,
              background: 'var(--apple-surface-muted)',
              marginBottom: '0.85rem',
              fontSize: '0.84rem',
              color: 'var(--apple-text-secondary)',
            }}
          >
            Creating new department/custom staff accounts requires Growth or Enterprise plan.
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
          <input
            className="apple-input"
            style={{ flex: '1 1 240px' }}
            placeholder="Search name, email, mobile, or employee ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Filter by account status"
            className="apple-select"
            style={{ width: 'auto', minWidth: 160 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="invited">Invited</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        {accountsQ.loading && !accountsQ.data ? (
          <SkeletonRows rows={5} />
        ) : accounts.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title="No staff accounts found"
            description="Create a staff account or clear search filters."
          />
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Staff accounts table">
            <table className="apple-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email / Mobile</th>
                  <th>Employee ID</th>
                  <th>Roles</th>
                  <th>Department</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr
                    key={acc.id}
                    style={{
                      cursor: 'pointer',
                      background: selectedUserId === acc.id ? 'var(--apple-surface-muted)' : undefined,
                    }}
                    onClick={() => {
                      setSelectedUserId(acc.id);
                      setDetailTab('profile');
                    }}
                  >
                    <td>
                      <strong>{acc.name}</strong>
                      <div style={{ fontSize: '0.73rem', color: 'var(--apple-text-secondary)' }}>
                        {acc.active_sessions_count || 0} active session(s)
                      </div>
                    </td>
                    <td>
                      <div>{acc.email || '—'}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--apple-text-secondary)' }}>{acc.phone || '—'}</div>
                    </td>
                    <td><code>{acc.employee_id || '—'}</code></td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                        {(acc.roles || []).map((r) => (
                          <span key={r.role_code} className="apple-pill apple-pill-info">
                            {r.role_name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>{acc.departments?.join(', ') || 'School-wide'}</td>
                    <td><StatusPill status={acc.account_status || 'active'} /></td>
                    <td>{formatTs(acc.last_login_at)}</td>
                    <td onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="apple-btn apple-btn-ghost apple-btn-sm"
                        title="View account details"
                        onClick={() => {
                          setSelectedUserId(acc.id);
                          setDetailTab('profile');
                        }}
                      >
                        <Eye size={13} aria-hidden="true" /> View
                      </button>
                      {canSecurity && acc.account_status !== 'suspended' && (
                        <button
                          type="button"
                          className="apple-btn apple-btn-ghost apple-btn-sm"
                          onClick={() => runAction(() => adminErpApi.suspendStaffAccount(schoolId, acc.id, {}), `Suspended ${acc.name}.`)}
                        >
                          <Ban size={13} aria-hidden="true" /> Suspend
                        </button>
                      )}
                      {canSecurity && acc.account_status === 'suspended' && (
                        <button
                          type="button"
                          className="apple-btn apple-btn-primary apple-btn-sm"
                          onClick={() => runAction(() => adminErpApi.reactivateStaffAccount(schoolId, acc.id), `Reactivated ${acc.name}.`)}
                        >
                          <CheckCircle2 size={13} aria-hidden="true" /> Reactivate
                        </button>
                      )}
                      {canSecurity && (
                        <button
                          type="button"
                          className="apple-btn apple-btn-ghost apple-btn-sm"
                          onClick={() => runAction(() => adminErpApi.forceLogoutStaffAccount(schoolId, acc.id), `Forced logout for ${acc.name}.`)}
                        >
                          <LogOut size={13} aria-hidden="true" /> Force Logout
                        </button>
                      )}
                      {canCreate && acc.account_status === 'invited' && (
                        <button
                          type="button"
                          className="apple-btn apple-btn-ghost apple-btn-sm"
                          onClick={() => runAction(() => adminErpApi.resendStaffInvite(schoolId, acc.id), `Invite refreshed for ${acc.name}.`)}
                        >
                          <Mail size={13} aria-hidden="true" /> Resend Invite
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Staff Account Detail Drawer / Card */}
      {selectedUserId && (
        <div className="apple-card" style={{ display: 'grid', gap: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div>
              <h4 style={{ margin: 0, fontSize: '1rem', fontFamily: 'var(--apple-font)' }}>
                {detailQ.data?.profile?.name || `Account #${selectedUserId}`}
              </h4>
              <div style={{ fontSize: '0.78rem', color: 'var(--apple-text-secondary)' }}>
                {detailQ.data?.profile?.email || ''} • {detailQ.data?.profile?.phone || ''}
              </div>
            </div>
            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setSelectedUserId(null)}>
              <X size={14} aria-hidden="true" /> Close
            </button>
          </div>

          <div className="apple-tabs" role="tablist">
            {[
              ['profile', 'Profile'],
              ['permissions', 'Roles & Effective Permissions'],
              ['sessions', 'Devices & Active Sessions'],
              ['login_history', 'Login History'],
              ['activity', 'Activity'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                className="apple-tab-btn"
                aria-selected={detailTab === id}
                onClick={() => setDetailTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {detailTab === 'profile' && (
            detailQ.loading ? <SkeletonRows rows={3} /> : detailQ.data?.profile && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                <div><strong>Status:</strong> <StatusPill status={detailQ.data.profile.account_status} /></div>
                <div><strong>Employee ID:</strong> <code>{detailQ.data.profile.employee_code || '—'}</code></div>
                <div><strong>Last Login:</strong> {formatTs(detailQ.data.profile.last_login_at)}</div>
                <div><strong>Last Login IP:</strong> {detailQ.data.profile.last_login_ip || '—'}</div>
                <div><strong>Password Set:</strong> {detailQ.data.profile.has_password ? 'Yes' : 'Pending onboarding'}</div>
                <div><strong>Created:</strong> {formatTs(detailQ.data.profile.created_at)}</div>
              </div>
            )
          )}

          {detailTab === 'permissions' && (
            detailQ.loading ? <SkeletonRows rows={4} /> : (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {(detailQ.data?.roles || []).map((r) => (
                    <span key={r.role_code} className="apple-pill apple-pill-info">
                      <Shield size={12} aria-hidden="true" /> {r.role_name} ({r.department_name || 'School-wide'})
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {Object.entries(detailQ.data?.effectivePermissions || {})
                    .filter(([, allowed]) => Boolean(allowed))
                    .map(([permKey]) => (
                      <span key={permKey} className="apple-pill apple-pill-success">
                        {permKey}: {detailQ.data?.permissionScopes?.[permKey] || 'school'}
                      </span>
                    ))}
                </div>
              </div>
            )
          )}

          {detailTab === 'sessions' && (
            sessionsQ.loading ? <SkeletonRows rows={3} /> : (sessionsQ.data || []).length === 0 ? (
              <EmptyState icon={Laptop} title="No sessions recorded" description="This account has not signed in with a session yet." />
            ) : (
              <div className="table-wrapper">
                <table className="apple-table">
                  <thead>
                    <tr>
                      <th>Browser / OS</th>
                      <th>Device</th>
                      <th>IP / Location</th>
                      <th>Session ID</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sessionsQ.data || []).map((s) => (
                      <tr key={s.id}>
                        <td><strong>{s.browser || 'Unknown'}</strong> • {s.os || 'Unknown'}</td>
                        <td>{s.device_type || 'Desktop'}</td>
                        <td>{s.ip_address || '—'} <div style={{ fontSize: '0.73rem', color: 'var(--apple-text-secondary)' }}>{s.approx_location || ''}</div></td>
                        <td><code>{s.session_id ? String(s.session_id).slice(0, 8) : `#${s.id}`}</code></td>
                        <td><StatusPill status={s.is_active ? 'active' : 'revoked'} /></td>
                        <td>
                          {canSecurity && s.is_active && s.session_id && (
                            <button
                              type="button"
                              className="apple-btn apple-btn-ghost apple-btn-sm"
                              onClick={() => runAction(() => adminErpApi.revokeStaffSession(schoolId, selectedUserId, s.session_id), 'Session revoked.')}
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {detailTab === 'login_history' && (
            loginHistoryQ.loading ? <SkeletonRows rows={3} /> : (loginHistoryQ.data || []).length === 0 ? (
              <EmptyState icon={History} title="No login attempts yet" description="Append-only login events will appear here on sign-in attempts." />
            ) : (
              <div className="table-wrapper">
                <table className="apple-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Result</th>
                      <th>IP</th>
                      <th>Approx Location</th>
                      <th>Browser</th>
                      <th>OS</th>
                      <th>Device</th>
                      <th>Session ID</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(loginHistoryQ.data || []).map((lh) => (
                      <tr key={lh.id}>
                        <td>{formatTs(lh.created_at)}</td>
                        <td>
                          <StatusPill status={lh.status === 'success' ? 'active' : 'failed'} />
                          {lh.failure_reason && (
                            <div style={{ fontSize: '0.73rem', color: 'var(--apple-text-secondary)' }}>{lh.failure_reason}</div>
                          )}
                        </td>
                        <td>{lh.ip_address || '—'}</td>
                        <td>{lh.approx_location || '—'}</td>
                        <td>{lh.browser || '—'}</td>
                        <td>{lh.os || '—'}</td>
                        <td>{lh.device_type || '—'}</td>
                        <td><code>{lh.session_id ? String(lh.session_id).slice(0, 8) : '—'}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {detailTab === 'activity' && (
            activityQ.loading ? <SkeletonRows rows={3} /> : (activityQ.data || []).length === 0 ? (
              <EmptyState icon={Activity} title="No activity recorded" description="Actions performed by this user in the school will appear here." />
            ) : (
              <div className="table-wrapper">
                <table className="apple-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Severity</th>
                      <th>Action</th>
                      <th>Entity</th>
                      <th>Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activityQ.data || []).map((ev) => (
                      <tr key={ev.id}>
                        <td>{formatTs(ev.created_at)}</td>
                        <td><StatusPill status={ev.severity || 'info'} /></td>
                        <td><strong>{ev.action}</strong></td>
                        <td>{ev.entity_type} #{ev.entity_id}</td>
                        <td>{ev.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      )}

      {/* Create Staff Account Modal (NO password field) */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-staff-title"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 60,
            padding: '1rem',
          }}
        >
          <form
            className="apple-card"
            onSubmit={submitCreateAccount}
            style={{ width: 'min(580px, 100%)', maxHeight: '90vh', overflowY: 'auto', display: 'grid', gap: '0.8rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 id="create-staff-title" style={{ margin: 0, fontSize: '1.08rem', fontFamily: 'var(--apple-font)' }}>
                Create Staff Account (Invited Status)
              </h3>
              <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setShowCreateModal(false)}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--apple-text-secondary)' }}>
              Account is created in <strong>invited</strong> status with no password. Password-setup link &amp; OTP activation run in Phase 3 onboarding.
            </p>
            <div className="apple-form-grid">
              <div className="apple-field">
                <label>Full Name</label>
                <input
                  className="apple-input"
                  required
                  value={createForm.fullName}
                  onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
                  placeholder="Ramesh Verma"
                />
              </div>
              <div className="apple-field">
                <label>Email</label>
                <input
                  type="email"
                  className="apple-input"
                  required
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  placeholder="ramesh@school.edu"
                />
              </div>
              <div className="apple-field">
                <label>Mobile Number</label>
                <input
                  className="apple-input"
                  required
                  value={createForm.mobile}
                  onChange={(e) => setCreateForm({ ...createForm, mobile: e.target.value })}
                  placeholder="9876543210"
                />
              </div>
              <div className="apple-field">
                <label>Employee ID</label>
                <input
                  className="apple-input"
                  required
                  value={createForm.employeeId}
                  onChange={(e) => setCreateForm({ ...createForm, employeeId: e.target.value })}
                  placeholder="EMP-2026-01"
                />
              </div>
              <div className="apple-field">
                <label>Department</label>
                <select
                  className="apple-select"
                  value={createForm.departmentId}
                  onChange={(e) => setCreateForm({ ...createForm, departmentId: e.target.value })}
                >
                  <option value="">Default from role</option>
                  {departments.map((d) => (
                    <option key={d.id} value={String(d.id)}>{d.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <strong style={{ display: 'block', marginBottom: '0.45rem', fontSize: '0.86rem' }}>
                Assign DB Roles
              </strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.4rem' }}>
                {availableRoles.map((r) => (
                  <label
                    key={r.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.45rem 0.6rem',
                      borderRadius: 8,
                      background: 'var(--apple-surface-muted)',
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={createForm.roleIds.includes(Number(r.id))}
                      onChange={() => toggleRoleSelection(r.id)}
                    />
                    <span>{r.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="apple-btn apple-btn-ghost" onClick={() => setShowCreateModal(false)}>
                Cancel
              </button>
              <button type="submit" className="apple-btn apple-btn-primary" disabled={creating}>
                <Plus size={14} aria-hidden="true" /> {creating ? 'Creating...' : 'Create Invited Account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
