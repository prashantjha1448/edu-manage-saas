import { useEffect, useState } from 'react';
import { RefreshCw, Shield } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { EmptyState, SectionHeader, SkeletonRows } from './AdminUiPrimitives.jsx';
import Phase1AcademicSetup from './Phase1AcademicSetup.jsx';
import RbacRolesPanel from './RbacRolesPanel.jsx';
import SchoolAuditLogsPanel from './SchoolAuditLogsPanel.jsx';
import StaffAccountsPanel from './StaffAccountsPanel.jsx';
import DocumentPoliciesPanel from './DocumentPoliciesPanel.jsx';

export default function SettingsWorkspace({
  schoolId,
  permissions = {},
  initialSection = 'academic',
  onPermissionsUpdated,
}) {
  const { pushToast } = useToast();
  const canManageAcademics = Boolean(
    permissions['academics.manage'] || permissions['academics.view'] || permissions['academics.edit']
  );
  const canManageSettings = Boolean(
    permissions['settings.manage'] || permissions['settings.view']
  );
  const canViewRoles = Boolean(
    permissions['rbac.roles.manage'] ||
      permissions['rbac.verify_admin'] ||
      permissions['settings.manage'] ||
      permissions['settings.view']
  );

  const canViewStaffAccounts = Boolean(
    permissions['rbac.roles.manage'] ||
      permissions['security.sessions.manage'] ||
      permissions['security.login_history.view'] ||
      permissions['settings.manage'] ||
      permissions['settings.view'] ||
      permissions['people.view']
  );

  const canViewDocPolicies = Boolean(
    permissions['admissions.manage'] ||
      permissions['admissions.view'] ||
      permissions['settings.manage'] ||
      permissions['settings.view']
  );

  const defaultSection = canManageAcademics
    ? initialSection
    : canViewStaffAccounts
      ? 'staff_accounts'
      : canViewRoles
        ? 'roles'
        : 'general';
  const [section, setSection] = useState(defaultSection);
  const [savingCell, setSavingCell] = useState('');

  const tabs = [
    ...(canManageAcademics ? [['academic', 'Academic Structure']] : []),
    ...(canViewStaffAccounts ? [['staff_accounts', 'Staff Accounts']] : []),
    ...(canViewRoles ? [['roles', 'Roles & Permissions']] : []),
    ...(canManageSettings
      ? [
          ['general', 'School Profile & Prefixes'],
          ...(canViewDocPolicies ? [['doc_policies', 'Admission Doc Policies']] : []),
          ['audit_logs', 'Audit Logs'],
          ['rbac', 'Legacy Permission Matrix'],
        ]
      : canViewDocPolicies
        ? [['doc_policies', 'Admission Doc Policies']]
        : []),
  ];

  const activeSection = tabs.some(([id]) => id === section) ? section : tabs[0]?.[0] || 'academic';

  const settingsQ = useAdminQuery(
    () => adminErpApi.getSettings(schoolId),
    [schoolId],
    { enabled: canManageSettings && activeSection === 'general' }
  );
  const classesEligibilityQ = useAdminQuery(
    () => adminErpApi.listClasses(schoolId, { limit: 100, activeOnly: 'true' }),
    [schoolId],
    { enabled: canManageSettings && activeSection === 'general' }
  );
  const rbacQ = useAdminQuery(
    () => adminErpApi.getPermissionsMatrix(schoolId),
    [schoolId],
    { enabled: canManageSettings && activeSection === 'rbac' }
  );

  const [settingsForm, setSettingsForm] = useState({
    schoolName: '',
    schoolEmail: '',
    schoolPhone: '',
    timezone: 'Asia/Kolkata',
    admissionPrefix: 'ADM',
    receiptPrefix: 'RCPT',
    tcPrefix: 'TC',
    lowAttendanceThreshold: 75,
    schoolBoard: 'CBSE',
    scholarPrefix: 'ADM',
    scholarSeparator: '-',
    scholarIncludeYear: true,
    scholarPadding: 4,
    scholarNextSeq: 1,
    enrollmentPrefix: 'ENR',
    enrollmentNextSeq: 1,
  });

  useEffect(() => {
    const sc = settingsQ.data?.school;
    const st = settingsQ.data?.settings;
    if (!sc && !st) return;
    setSettingsForm({
      schoolName: sc?.name || '',
      schoolEmail: sc?.email || '',
      schoolPhone: sc?.phone || '',
      timezone: st?.timezone || 'Asia/Kolkata',
      admissionPrefix: st?.admission_prefix || 'ADM',
      receiptPrefix: st?.receipt_prefix || 'RCPT',
      tcPrefix: st?.tc_prefix || 'TC',
      lowAttendanceThreshold: Number(st?.low_attendance_threshold ?? 75),
      schoolBoard: st?.school_board || 'CBSE',
      scholarPrefix: st?.scholar_prefix || 'ADM',
      scholarSeparator: st?.scholar_separator ?? '-',
      scholarIncludeYear: st?.scholar_include_year ?? true,
      scholarPadding: Number(st?.scholar_padding ?? 4),
      scholarNextSeq: Number(st?.scholar_next_seq ?? 1),
      enrollmentPrefix: st?.enrollment_prefix || 'ENR',
      enrollmentNextSeq: Number(st?.enrollment_next_seq ?? 1),
    });
  }, [settingsQ.data]);

  return (
    <div>
      <SectionHeader
        title="Settings"
        subtitle="Configure academic structure, dynamic classes & sections, school preferences, and access permissions."
      />

      <div className="apple-tabs" role="tablist" aria-label="Settings sections">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="apple-tab-btn"
            aria-selected={activeSection === id}
            onClick={() => setSection(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {activeSection === 'academic' && <Phase1AcademicSetup schoolId={schoolId} embedded initialTab="classes" />}

      {activeSection === 'staff_accounts' && (
        <StaffAccountsPanel schoolId={schoolId} permissions={permissions} />
      )}

      {activeSection === 'audit_logs' && (
        <SchoolAuditLogsPanel schoolId={schoolId} />
      )}

      {activeSection === 'doc_policies' && (
        <DocumentPoliciesPanel
          schoolId={schoolId}
          canManage={Boolean(permissions['admissions.manage'] || permissions['settings.manage'])}
        />
      )}

      {activeSection === 'roles' && (
        <RbacRolesPanel
          schoolId={schoolId}
          permissions={permissions}
          onPermissionsUpdated={onPermissionsUpdated}
        />
      )}

      {activeSection === 'general' && (
        settingsQ.loading && !settingsQ.data ? (
          <div className="apple-card"><SkeletonRows rows={4} /></div>
        ) : settingsQ.error && !settingsQ.data ? (
          <div className="apple-card">
            <div className="alert alert-error" role="alert" style={{ marginBottom: '0.75rem' }}>{settingsQ.error}</div>
            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => settingsQ.reload()}>
              <RefreshCw size={14} aria-hidden="true" /> Retry
            </button>
          </div>
        ) : (
          <form
            className="apple-card apple-form-grid"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await adminErpApi.updateSettings(schoolId, settingsForm);
                pushToast('School settings updated.');
                await settingsQ.reload();
              } catch (err) {
                pushToast(err.message, { type: 'error' });
              }
            }}
          >
            <div className="apple-field">
              <label>School Name</label>
              <input
                className="apple-input"
                required
                value={settingsForm.schoolName}
                onChange={(e) => setSettingsForm({ ...settingsForm, schoolName: e.target.value })}
              />
            </div>
            <div className="apple-field">
              <label>School Email</label>
              <input
                type="email"
                className="apple-input"
                value={settingsForm.schoolEmail}
                onChange={(e) => setSettingsForm({ ...settingsForm, schoolEmail: e.target.value })}
              />
            </div>
            <div className="apple-field">
              <label>Phone</label>
              <input
                className="apple-input"
                value={settingsForm.schoolPhone}
                onChange={(e) => setSettingsForm({ ...settingsForm, schoolPhone: e.target.value })}
              />
            </div>
            <div className="apple-field">
              <label>Low Attendance Threshold (%)</label>
              <input
                type="number"
                min={1}
                max={100}
                className="apple-input"
                value={settingsForm.lowAttendanceThreshold}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, lowAttendanceThreshold: Number(e.target.value) })
                }
              />
            </div>
            <div className="apple-field">
              <label>Admission Prefix</label>
              <input
                className="apple-input"
                value={settingsForm.admissionPrefix}
                onChange={(e) => setSettingsForm({ ...settingsForm, admissionPrefix: e.target.value })}
              />
            </div>
            <div className="apple-field">
              <label>Receipt Prefix</label>
              <input
                className="apple-input"
                value={settingsForm.receiptPrefix}
                onChange={(e) => setSettingsForm({ ...settingsForm, receiptPrefix: e.target.value })}
              />
            </div>
            <div className="apple-field">
              <label>TC Prefix</label>
              <input
                className="apple-input"
                value={settingsForm.tcPrefix}
                onChange={(e) => setSettingsForm({ ...settingsForm, tcPrefix: e.target.value })}
              />
            </div>
            <div className="apple-field">
              <label>School Affiliation Board</label>
              <select
                className="apple-select"
                value={settingsForm.schoolBoard}
                onChange={(e) => setSettingsForm({ ...settingsForm, schoolBoard: e.target.value })}
              >
                {['CBSE', 'ICSE', 'STATE', 'IB', 'IGCSE'].map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div className="apple-field">
              <label>Scholar No Prefix</label>
              <input
                className="apple-input"
                value={settingsForm.scholarPrefix}
                onChange={(e) => setSettingsForm({ ...settingsForm, scholarPrefix: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="apple-field">
              <label>Scholar Separator</label>
              <select
                className="apple-select"
                value={settingsForm.scholarSeparator}
                onChange={(e) => setSettingsForm({ ...settingsForm, scholarSeparator: e.target.value })}
              >
                <option value="-">Hyphen (-)</option>
                <option value="/">Slash (/)</option>
                <option value="">None</option>
              </select>
            </div>
            <div className="apple-field">
              <label>Digit Padding</label>
              <input
                type="number"
                min={2}
                max={8}
                className="apple-input"
                value={settingsForm.scholarPadding}
                onChange={(e) => setSettingsForm({ ...settingsForm, scholarPadding: Number(e.target.value) })}
              />
            </div>
            <div className="apple-field">
              <label>Next Scholar Sequence</label>
              <input
                type="number"
                min={1}
                className="apple-input"
                value={settingsForm.scholarNextSeq}
                onChange={(e) => setSettingsForm({ ...settingsForm, scholarNextSeq: Number(e.target.value) })}
              />
            </div>
            <div className="apple-field">
              <label>Include Admission Year</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: '0.45rem' }}>
                <input
                  type="checkbox"
                  checked={Boolean(settingsForm.scholarIncludeYear)}
                  onChange={(e) => setSettingsForm({ ...settingsForm, scholarIncludeYear: e.target.checked })}
                />
                Include {new Date().getFullYear()} in Scholar No
              </label>
            </div>
            <div className="apple-field">
              <label>Enrollment No Prefix</label>
              <input
                className="apple-input"
                value={settingsForm.enrollmentPrefix}
                onChange={(e) => setSettingsForm({ ...settingsForm, enrollmentPrefix: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="apple-field">
              <label>Next Enrollment Sequence</label>
              <input
                type="number"
                min={1}
                className="apple-input"
                value={settingsForm.enrollmentNextSeq}
                onChange={(e) => setSettingsForm({ ...settingsForm, enrollmentNextSeq: Number(e.target.value) })}
              />
            </div>
            <div className="apple-field" style={{ gridColumn: '1 / -1' }}>
              <div
                style={{
                  padding: '0.65rem 0.9rem',
                  borderRadius: 10,
                  background: 'var(--apple-surface-alt)',
                  border: '1px solid var(--apple-border)',
                  fontSize: '0.84rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '1.25rem',
                }}
              >
                <span>
                  Next Scholar Preview:{' '}
                  <strong>
                    {[
                      settingsForm.scholarPrefix || 'ADM',
                      ...(settingsForm.scholarIncludeYear ? [String(new Date().getFullYear())] : []),
                      String(settingsForm.scholarNextSeq || 1).padStart(Number(settingsForm.scholarPadding || 4), '0'),
                    ].join(settingsForm.scholarSeparator ?? '-')}
                  </strong>
                </span>
                <span>
                  Next Enrollment Preview:{' '}
                  <strong>
                    {[
                      settingsForm.enrollmentPrefix || 'ENR',
                      String(new Date().getFullYear()),
                      String(settingsForm.enrollmentNextSeq || 1).padStart(Number(settingsForm.scholarPadding || 4), '0'),
                    ].join(settingsForm.scholarSeparator ?? '-')}
                  </strong>
                </span>
                <span style={{ color: 'var(--apple-text-secondary)' }}>
                  Legacy scholar numbers remain valid for student login via aliases.
                </span>
              </div>
            </div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="apple-btn apple-btn-primary">
                Save Settings
              </button>
            </div>
            <div className="apple-field" style={{ gridColumn: '1 / -1', marginTop: '0.5rem', borderTop: '1px solid var(--apple-border)', paddingTop: '0.9rem' }}>
              <label>Student-Login Eligibility Policy (By Class)</label>
              <p style={{ margin: '0 0 0.5rem', fontSize: '0.8rem', color: 'var(--apple-text-secondary)' }}>
                Toggle which active classes are eligible to create an independent student login portal account during admission approval.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {(classesEligibilityQ.data?.items || []).map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    className={`apple-btn apple-btn-sm ${cls.allow_student_login ? 'apple-btn-primary' : 'apple-btn-ghost'}`}
                    style={!cls.allow_student_login ? { border: '1px solid var(--apple-border)' } : undefined}
                    onClick={async () => {
                      try {
                        await adminErpApi.updateClass(schoolId, cls.id, { allowStudentLogin: !cls.allow_student_login });
                        pushToast(`${cls.name}: student login ${!cls.allow_student_login ? 'enabled' : 'disabled'}.`);
                        await classesEligibilityQ.reload();
                      } catch (err) {
                        pushToast(err.message, { type: 'error' });
                      }
                    }}
                  >
                    {cls.name}: {cls.allow_student_login ? 'Allowed' : 'Blocked'}
                  </button>
                ))}
              </div>
            </div>
          </form>
        )
      )}

      {activeSection === 'rbac' && (
        <div className="apple-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <p
              style={{
                margin: 0,
                fontSize: '0.86rem',
                color: 'var(--apple-text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Shield size={15} aria-hidden="true" /> Click any permission cell to toggle access cleanly per role.
            </p>
            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => rbacQ.reload()}>
              <RefreshCw size={13} aria-hidden="true" /> Refresh
            </button>
          </div>

          {rbacQ.error && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: '0.75rem' }}>
              {rbacQ.error}
            </div>
          )}

          {rbacQ.loading && !rbacQ.data ? (
            <SkeletonRows rows={6} />
          ) : !(rbacQ.data?.catalog?.length && rbacQ.data?.roles?.length) ? (
            <EmptyState
              icon={Shield}
              title="Permission matrix unavailable"
              description={rbacQ.error || 'Could not load role permissions. Click Refresh to try again.'}
            />
          ) : (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Role permission matrix">
              <table className="apple-table">
                <thead>
                  <tr>
                    <th>Permission</th>
                    {rbacQ.data.roles.map((r) => (
                      <th key={r}>{r}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rbacQ.data.catalog.map((perm) => (
                    <tr key={perm.key}>
                      <td>
                        <strong>{perm.label}</strong>
                        <div style={{ fontSize: '0.73rem', color: 'var(--apple-text-secondary)' }}>{perm.key}</div>
                      </td>
                      {rbacQ.data.roles.map((role) => {
                        const allowed = Boolean(rbacQ.data.matrix?.[role]?.[perm.key]);
                        const cellKey = `${role}:${perm.key}`;
                        const busy = savingCell === cellKey;
                        const lockedAdminManage = role === 'admin' && perm.key === 'settings.manage';
                        return (
                          <td key={role}>
                            <button
                              type="button"
                              disabled={busy || lockedAdminManage}
                              title={lockedAdminManage ? 'Required for School Admin access' : `Toggle ${perm.key} for ${role}`}
                              className={`apple-btn apple-btn-sm ${allowed ? 'apple-btn-primary' : 'apple-btn-ghost'}`}
                              onClick={async () => {
                                setSavingCell(cellKey);
                                try {
                                  const res = await adminErpApi.updatePermission(schoolId, {
                                    role,
                                    permissionKey: perm.key,
                                    isAllowed: !allowed,
                                  });
                                  if (res?.data?.matrix) {
                                    rbacQ.setData({
                                      catalog: res.data.catalog,
                                      roles: res.data.roles,
                                      matrix: res.data.matrix,
                                    });
                                  } else {
                                    await rbacQ.reload();
                                  }
                                  if (role === 'admin') {
                                    onPermissionsUpdated?.();
                                  }
                                  pushToast(`${role} → ${perm.key} updated.`);
                                } catch (err) {
                                  pushToast(err.message, { type: 'error' });
                                } finally {
                                  setSavingCell('');
                                }
                              }}
                            >
                              {busy ? '...' : allowed ? 'Allow' : 'Deny'}
                            </button>
                          </td>
                        );
                      })}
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
