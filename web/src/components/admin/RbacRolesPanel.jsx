import { useMemo, useState } from 'react';
import { CheckCircle2, Copy, Plus, RefreshCw, Shield, ShieldCheck, Trash2, Users } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { EmptyState, SkeletonRows, StatusPill } from './AdminUiPrimitives.jsx';

export default function RbacRolesPanel({ schoolId, permissions = {}, onPermissionsUpdated }) {
  const { pushToast } = useToast();
  const canManageRoles = Boolean(permissions['rbac.roles.manage'] || permissions['settings.manage']);
  const canVerifyAdmin = Boolean(permissions['rbac.verify_admin']);

  const catalogQ = useAdminQuery(() => adminErpApi.getRbacCatalog(schoolId), [schoolId]);
  const rolesQ = useAdminQuery(() => adminErpApi.listRbacRoles(schoolId), [schoolId]);
  const assignmentsQ = useAdminQuery(() => adminErpApi.listRbacAssignments(schoolId), [schoolId]);
  const usersQ = useAdminQuery(() => adminErpApi.listRbacUsers(schoolId), [schoolId]);

  const catalogData = catalogQ.data;
  const customRolesEnabled = Boolean(catalogData?.customRolesEnabled);
  const departments = catalogData?.departments || [];
  const catalog = catalogData?.catalog || [];
  const scopes = catalogData?.scopes || ['own', 'assigned_class', 'department', 'school'];
  const templates = catalogData?.templates || [];
  const rolesList = rolesQ.data || [];
  const assignments = assignmentsQ.data || [];
  const schoolUsers = usersQ.data || [];

  const groupedCatalog = useMemo(() => {
    const groups = new Map();
    for (const item of catalog) {
      const grp = item.group || 'General';
      if (!groups.has(grp)) groups.set(grp, []);
      groups.get(grp).push(item);
    }
    return [...groups.entries()];
  }, [catalog]);

  const [editingRoleId, setEditingRoleId] = useState(null);
  const [roleForm, setRoleForm] = useState({
    name: '',
    code: '',
    description: '',
    departmentId: '',
  });
  const [permState, setPermState] = useState({});
  const [savingRole, setSavingRole] = useState(false);

  const [deptName, setDeptName] = useState('');
  const [assignForm, setAssignForm] = useState({ userId: '', roleId: '', departmentId: '' });
  const [roleUsersModal, setRoleUsersModal] = useState(null);

  const reloadAll = async () => {
    await Promise.all([catalogQ.reload(), rolesQ.reload(), assignmentsQ.reload(), usersQ.reload()]);
    onPermissionsUpdated?.();
  };

  function resetRoleEditor() {
    setEditingRoleId(null);
    setRoleForm({ name: '', code: '', description: '', departmentId: '' });
    setPermState({});
  }

  function startEditRole(role) {
    setEditingRoleId(role.id);
    setRoleForm({
      name: role.name || '',
      code: role.code || '',
      description: role.description || '',
      departmentId: role.department_id ? String(role.department_id) : '',
    });
    const next = {};
    if (role.explicitPermissions?.length > 0) {
      for (const p of role.explicitPermissions) {
        if (p.isAllowed) next[p.permissionKey] = p.scope || 'school';
      }
    } else if (role.effectivePermissions) {
      for (const [k, allowed] of Object.entries(role.effectivePermissions)) {
        if (allowed) next[k] = 'school';
      }
    }
    setPermState(next);
  }

  function applyTemplate(templateCode) {
    const tpl = templates.find((t) => t.code === templateCode);
    if (!tpl) return;
    const dept = departments.find((d) => d.code === tpl.departmentCode);
    setEditingRoleId(null);
    setRoleForm({
      name: tpl.name,
      code: tpl.code,
      description: tpl.description || '',
      departmentId: dept ? String(dept.id) : '',
    });
  }

  function togglePerm(key) {
    setPermState((prev) => {
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = 'school';
      return next;
    });
  }

  async function saveRole(e) {
    e.preventDefault();
    setSavingRole(true);
    try {
      const permissionEntries = Object.entries(permState).map(([permissionKey, scope]) => ({
        permissionKey,
        scope,
        isAllowed: true,
      }));
      const payload = {
        name: roleForm.name,
        code: roleForm.code || undefined,
        description: roleForm.description || null,
        departmentId: roleForm.departmentId ? Number(roleForm.departmentId) : null,
        permissions: permissionEntries,
      };
      if (editingRoleId) {
        await adminErpApi.updateRbacRole(schoolId, editingRoleId, payload);
        pushToast('Role updated.');
      } else {
        await adminErpApi.createRbacRole(schoolId, payload);
        pushToast('Custom role created.');
      }
      resetRoleEditor();
      await reloadAll();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setSavingRole(false);
    }
  }

  if (catalogQ.loading && !catalogData) {
    return <div className="apple-card"><SkeletonRows rows={6} /></div>;
  }

  const pendingAdmins = assignments.filter(
    (a) => a.role_code === 'admin' && a.principal_verified === false
  );

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      {!customRolesEnabled && (
        <div className="apple-card" style={{ borderColor: 'rgba(217, 119, 6, 0.4)' }}>
          <strong>Starter Plan — Single School Admin Mode</strong>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.86rem', color: 'var(--apple-text-secondary)' }}>
            Custom department and staff roles unlock on Growth and Enterprise plans. Core system roles included in your plan remain active below.
          </p>
        </div>
      )}

      {/* Pending Principal Verifications */}
      {pendingAdmins.length > 0 && (
        <div className="apple-card" style={{ borderColor: 'rgba(37, 99, 235, 0.35)' }}>
          <h3 style={{ margin: '0 0 0.6rem', fontSize: '1rem', fontFamily: 'var(--apple-font)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={16} aria-hidden="true" /> Pending School Admin Verification
          </h3>
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {pendingAdmins.map((pa) => (
              <div
                key={pa.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 0.75rem',
                  borderRadius: 10,
                  background: 'var(--apple-surface-muted)',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <strong>{pa.user_name}</strong> ({pa.user_email || pa.user_phone})
                  <div style={{ fontSize: '0.78rem', color: 'var(--apple-text-secondary)' }}>
                    Assigned role: School Admin — requires Principal sign-off before activation.
                  </div>
                </div>
                {canVerifyAdmin ? (
                  <button
                    type="button"
                    className="apple-btn apple-btn-primary apple-btn-sm"
                    onClick={async () => {
                      try {
                        await adminErpApi.verifyAdminAssignment(schoolId, pa.id);
                        pushToast(`Verified School Admin access for ${pa.user_name}.`);
                        await reloadAll();
                      } catch (err) {
                        pushToast(err.message, { type: 'error' });
                      }
                    }}
                  >
                    <CheckCircle2 size={13} aria-hidden="true" /> Verify Admin
                  </button>
                ) : (
                  <StatusPill status="pending" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Roles Table + Quick Department Creator */}
      <div className="apple-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontFamily: 'var(--apple-font)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Shield size={16} aria-hidden="true" /> School Roles Directory
            </h3>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--apple-text-secondary)' }}>
              Database-driven roles scoped to active modules in your subscription plan.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {customRolesEnabled && canManageRoles && (
              <form
                style={{ display: 'flex', gap: '0.4rem' }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await adminErpApi.createRbacDepartment(schoolId, { name: deptName });
                    setDeptName('');
                    pushToast('Department added.');
                    await catalogQ.reload();
                  } catch (err) {
                    pushToast(err.message, { type: 'error' });
                  }
                }}
              >
                <input
                  className="apple-input"
                  style={{ minWidth: 160 }}
                  placeholder="New department..."
                  required
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                />
                <button type="submit" className="apple-btn apple-btn-ghost apple-btn-sm">
                  <Plus size={13} aria-hidden="true" /> Add Dept
                </button>
              </form>
            )}
            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={reloadAll}>
              <RefreshCw size={13} aria-hidden="true" /> Refresh
            </button>
          </div>
        </div>

        {rolesList.length === 0 ? (
          <EmptyState icon={Shield} title="No roles found" description="Refresh to initialize school roles." />
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="School roles list">
            <table className="apple-table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Department</th>
                  <th>Assigned Users</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rolesList.map((role) => (
                  <tr key={role.id}>
                    <td>
                      <strong>{role.name}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--apple-text-secondary)' }}>
                        <code>{role.code}</code> {role.is_system ? '• System' : '• Custom'}
                      </div>
                    </td>
                    <td>{role.department_name || '—'}</td>
                    <td>
                      <button
                        type="button"
                        className="apple-btn apple-btn-ghost apple-btn-sm"
                        onClick={async () => {
                          try {
                            const res = await adminErpApi.getRbacRoleUsers(schoolId, role.id);
                            setRoleUsersModal(res.data);
                          } catch (err) {
                            pushToast(err.message, { type: 'error' });
                          }
                        }}
                      >
                        <Users size={13} aria-hidden="true" /> {role.assigned_user_count ?? 0} users
                      </button>
                    </td>
                    <td><StatusPill status={role.is_active ? 'active' : 'inactive'} /></td>
                    <td style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {customRolesEnabled && canManageRoles && role.code !== 'admin' && (
                        <>
                          <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => startEditRole(role)}>
                            Edit
                          </button>
                          <button
                            type="button"
                            className="apple-btn apple-btn-ghost apple-btn-sm"
                            onClick={async () => {
                              try {
                                await adminErpApi.duplicateRbacRole(schoolId, role.id, {});
                                pushToast(`Duplicated "${role.name}".`);
                                await reloadAll();
                              } catch (err) {
                                pushToast(err.message, { type: 'error' });
                              }
                            }}
                          >
                            <Copy size={12} aria-hidden="true" /> Duplicate
                          </button>
                          <button
                            type="button"
                            className="apple-btn apple-btn-ghost apple-btn-sm"
                            onClick={async () => {
                              try {
                                await adminErpApi.updateRbacRole(schoolId, role.id, { isActive: !role.is_active });
                                pushToast(role.is_active ? 'Role deactivated.' : 'Role activated.');
                                await reloadAll();
                              } catch (err) {
                                pushToast(err.message, { type: 'error' });
                              }
                            }}
                          >
                            {role.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {roleUsersModal && (
          <div style={{ marginTop: '0.85rem', padding: '0.85rem', borderRadius: 12, background: 'var(--apple-surface-muted)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <strong>Users assigned to {roleUsersModal.role?.name}</strong>
              <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setRoleUsersModal(null)}>
                Close
              </button>
            </div>
            {(roleUsersModal.users || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--apple-text-secondary)' }}>
                No users currently assigned to this role.
              </p>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {roleUsersModal.users.map((u) => (
                  <span key={u.user_id} className="apple-pill apple-pill-info">
                    {u.name} ({u.email || u.phone || `#${u.user_id}`})
                    {u.principal_verified === false ? ' • Pending Verification' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Custom Role Builder (Plan Gated) */}
      {customRolesEnabled && canManageRoles && (
        <form className="apple-card" onSubmit={saveRole} style={{ display: 'grid', gap: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontFamily: 'var(--apple-font)' }}>
              {editingRoleId ? `Edit Role: ${roleForm.name}` : 'Create Custom Role'}
            </h3>
            {!editingRoleId && templates.length > 0 && (
              <select
                aria-label="Prefill from role template"
                className="apple-select"
                style={{ width: 'auto' }}
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) applyTemplate(e.target.value);
                }}
              >
                <option value="">Prefill from role template...</option>
                {templates.map((t) => (
                  <option key={t.code} value={t.code}>{t.name}</option>
                ))}
              </select>
            )}
          </div>

          <div className="apple-form-grid">
            <div className="apple-field">
              <label>Role Name</label>
              <input
                className="apple-input"
                required
                value={roleForm.name}
                onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                placeholder="e.g. Head Librarian"
              />
            </div>
            <div className="apple-field">
              <label>Role Code</label>
              <input
                className="apple-input"
                disabled={Boolean(editingRoleId)}
                value={roleForm.code}
                onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value })}
                placeholder="head_librarian"
              />
            </div>
            <div className="apple-field">
              <label>Department</label>
              <select
                className="apple-select"
                value={roleForm.departmentId}
                onChange={(e) => setRoleForm({ ...roleForm, departmentId: e.target.value })}
              >
                <option value="">School-wide (All Departments)</option>
                {departments.map((d) => (
                  <option key={d.id} value={String(d.id)}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="apple-field">
              <label>Description</label>
              <input
                className="apple-input"
                value={roleForm.description}
                onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                placeholder="Responsibilities & scope"
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '0.75rem' }}>
            {groupedCatalog.map(([groupName, entries]) => (
              <div key={groupName} style={{ padding: '0.75rem', borderRadius: 12, background: 'var(--apple-surface-muted)' }}>
                <strong style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.88rem' }}>{groupName}</strong>
                <div style={{ display: 'grid', gap: '0.4rem' }}>
                  {entries.map((entry) => {
                    const checked = Boolean(permState[entry.key]);
                    return (
                      <div key={entry.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', fontSize: '0.81rem' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePerm(entry.key)}
                          />
                          <span>{entry.label}</span>
                        </label>
                        {checked && (
                          <select
                            aria-label={`Scope for ${entry.key}`}
                            className="apple-select"
                            style={{ width: 'auto', minHeight: 28, fontSize: '0.75rem', padding: '0.15rem 0.4rem' }}
                            value={permState[entry.key]}
                            onChange={(e) => setPermState((prev) => ({ ...prev, [entry.key]: e.target.value }))}
                          >
                            {scopes.map((sc) => (
                              <option key={sc} value={sc}>{sc}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="submit" className="apple-btn apple-btn-primary" disabled={savingRole}>
              {savingRole ? 'Saving...' : editingRoleId ? 'Save Role Changes' : 'Create Custom Role'}
            </button>
            {editingRoleId && (
              <button type="button" className="apple-btn apple-btn-ghost" onClick={resetRoleEditor}>
                Cancel Edit
              </button>
            )}
          </div>
        </form>
      )}

      {/* Multi-Role User Assignment */}
      {canManageRoles && (
        <div className="apple-card" style={{ display: 'grid', gap: '0.85rem' }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontFamily: 'var(--apple-font)' }}>
            Assign Roles to Users (Multi-Role Supported)
          </h3>
          <form
            className="apple-form-grid"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await adminErpApi.assignRbacRole(schoolId, {
                  userId: Number(assignForm.userId),
                  roleId: Number(assignForm.roleId),
                  departmentId: assignForm.departmentId ? Number(assignForm.departmentId) : undefined,
                });
                pushToast(res.message || 'Role assigned.');
                setAssignForm({ userId: '', roleId: '', departmentId: '' });
                await reloadAll();
              } catch (err) {
                pushToast(err.message, { type: 'error' });
              }
            }}
          >
            <div className="apple-field">
              <label>School User</label>
              <select
                className="apple-select"
                required
                value={assignForm.userId}
                onChange={(e) => setAssignForm({ ...assignForm, userId: e.target.value })}
              >
                <option value="">Select user in this school...</option>
                {schoolUsers.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.name} ({u.email || u.phone || `#${u.id}`})
                  </option>
                ))}
              </select>
            </div>
            <div className="apple-field">
              <label>Role</label>
              <select
                className="apple-select"
                required
                value={assignForm.roleId}
                onChange={(e) => setAssignForm({ ...assignForm, roleId: e.target.value })}
              >
                <option value="">Select role...</option>
                {rolesList.filter((r) => r.is_active).map((r) => (
                  <option key={r.id} value={String(r.id)}>{r.name} ({r.code})</option>
                ))}
              </select>
            </div>
            <div className="apple-field">
              <label>Department Override</label>
              <select
                className="apple-select"
                value={assignForm.departmentId}
                onChange={(e) => setAssignForm({ ...assignForm, departmentId: e.target.value })}
              >
                <option value="">Default from role</option>
                {departments.map((d) => (
                  <option key={d.id} value={String(d.id)}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="apple-btn apple-btn-primary">
                Assign Role
              </button>
            </div>
          </form>

          {assignments.length > 0 && (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Active role assignments">
              <table className="apple-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Assigned Role</th>
                    <th>Department</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.user_name}</strong>
                        <div style={{ fontSize: '0.75rem', color: 'var(--apple-text-secondary)' }}>
                          {a.user_email || a.user_phone}
                        </div>
                      </td>
                      <td>{a.role_name} (<code>{a.role_code}</code>)</td>
                      <td>{a.department_name || 'School-wide'}</td>
                      <td>
                        <StatusPill status={a.principal_verified ? 'active' : 'pending'} />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="apple-btn apple-btn-ghost apple-btn-sm"
                          onClick={async () => {
                            try {
                              await adminErpApi.revokeRbacAssignment(schoolId, a.id);
                              pushToast('Role assignment revoked.');
                              await reloadAll();
                            } catch (err) {
                              pushToast(err.message, { type: 'error' });
                            }
                          }}
                        >
                          <Trash2 size={13} aria-hidden="true" /> Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
