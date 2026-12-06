import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowLeft, Eye, Lock, Plus, RefreshCw, ShieldAlert, SlidersHorizontal, UserPlus } from 'lucide-react';
import {
  selectPlatformAuth,
  setDetailSchoolId,
  setSchoolStatusFilter,
  setSelectedSchoolId,
} from '../store/authSlice.js';
import {
  formatApiError,
  useCreateSchoolAdminMutation,
  useCreateSchoolMutation,
  usePatchLicenseStatusMutation,
  useUpdateLicenseMutation,
} from '../store/platformApi.js';
import {
  compactObject,
  extractFeatureEntries,
  formatDateOnly,
  formatInr,
  normalizeSlug,
  paymentModeLabel,
  statusTone,
  toIsoOrUndefined,
  toLocalInputValue,
} from '../utils/formatters.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import PaginationControls from './PaginationControls.jsx';
import SchoolDetailPanel from './SchoolDetailPanel.jsx';

const LICENSE_STATUSES = ['active', 'grace', 'limited', 'expired', 'locked'];

function collectFeatureKeys(planFeatures, currentFlags) {
  const keys = new Set();
  if (Array.isArray(planFeatures)) {
    for (const key of planFeatures) keys.add(String(key));
  } else if (planFeatures && typeof planFeatures === 'object') {
    for (const key of Object.keys(planFeatures)) keys.add(key);
  }
  if (currentFlags && typeof currentFlags === 'object') {
    for (const key of Object.keys(currentFlags)) keys.add(key);
  }
  return Array.from(keys).sort();
}

function buildInitialFeatureFlags(planFeatures, existingFlags) {
  const result = {};
  if (Array.isArray(planFeatures)) {
    for (const key of planFeatures) result[String(key)] = true;
  } else if (planFeatures && typeof planFeatures === 'object') {
    for (const [k, v] of Object.entries(planFeatures)) result[k] = Boolean(v);
  }
  if (existingFlags && typeof existingFlags === 'object') {
    for (const [k, v] of Object.entries(existingFlags)) result[k] = Boolean(v);
  }
  return result;
}

function isExpiringWithin30Days(school) {
  if (!school.license_ends_at) return false;
  if (!['active', 'grace', 'limited'].includes(school.license_status)) return false;
  const endMs = new Date(school.license_ends_at).getTime();
  const nowMs = Date.now();
  return endMs >= nowMs && endMs <= nowMs + 30 * 86400000;
}

export default function SchoolsLicensesPanel({ schools, plans, loading, onReload }) {
  const dispatch = useDispatch();
  const { detailSchoolId, schoolStatusFilter } = useSelector(selectPlatformAuth);

  const [createSchool, { isLoading: creatingSchool }] = useCreateSchoolMutation();
  const [updateLicense, { isLoading: savingLicense }] = useUpdateLicenseMutation();
  const [patchLicenseStatus, { isLoading: patchingStatus }] = usePatchLicenseStatusMutation();
  const [createSchoolAdmin, { isLoading: addingAdmin }] = useCreateSchoolAdminMutation();

  const busy = creatingSchool || savingLicense || patchingStatus || addingAdmin;

  const [banner, setBanner] = useState(null);
  const [createViewOpen, setCreateViewOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const [statusConfirm, setStatusConfirm] = useState(null);

  const [createForm, setCreateForm] = useState({
    schoolName: '',
    schoolCode: '',
    slug: '',
    board: 'CBSE',
    city: '',
    state: '',
    customDomain: '',
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    adminPassword: '',
    planCode: plans[0]?.code || 'starter',
    startsAt: '',
    endsAt: '',
  });

  const [editingSchool, setEditingSchool] = useState(null);
  const [licenseForm, setLicenseForm] = useState(null);
  const [customFlagName, setCustomFlagName] = useState('');

  const [adminTargetSchool, setAdminTargetSchool] = useState(null);
  const [adminForm, setAdminForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
  });

  function openLicenseEditor(school) {
    const matchedPlan = plans.find((p) => p.code === school.plan_code) || plans[0];
    setEditingSchool(school);
    setAdminTargetSchool(null);
    setCustomFlagName('');
    setLicenseForm({
      planCode: school.plan_code || matchedPlan?.code || 'starter',
      status: school.license_status || 'active',
      startsAt: toLocalInputValue(school.license_starts_at),
      endsAt: toLocalInputValue(school.license_ends_at),
      graceEndsAt: toLocalInputValue(school.grace_ends_at),
      maxStudents: String(school.max_students ?? matchedPlan?.default_max_students ?? 500),
      maxStorageMb: String(school.max_storage_mb ?? matchedPlan?.default_max_storage_mb ?? 5120),
      featureFlags: buildInitialFeatureFlags(matchedPlan?.features, school.feature_flags),
      statusReason: '',
    });
  }

  function handlePlanChange(nextPlanCode) {
    const plan = plans.find((p) => p.code === nextPlanCode);
    setLicenseForm((prev) => ({
      ...prev,
      planCode: nextPlanCode,
      maxStudents: plan ? String(plan.default_max_students) : prev.maxStudents,
      maxStorageMb: plan ? String(plan.default_max_storage_mb) : prev.maxStorageMb,
      featureFlags: plan
        ? buildInitialFeatureFlags(plan.features, prev.featureFlags)
        : prev.featureFlags,
    }));
  }

  async function handleCreateSchool(event) {
    event.preventDefault();
    setBanner(null);
    try {
      const payload = compactObject({
        ...createForm,
        slug: normalizeSlug(createForm.slug || createForm.schoolCode),
        startsAt: toIsoOrUndefined(createForm.startsAt),
        endsAt: toIsoOrUndefined(createForm.endsAt),
      });
      await createSchool(payload).unwrap();
      setBanner({ type: 'ok', text: `Created school "${createForm.schoolName}".` });
      setCreateViewOpen(false);
      setCreateForm({
        schoolName: '',
        schoolCode: '',
        slug: '',
        board: 'CBSE',
        city: '',
        state: '',
        customDomain: '',
        adminName: '',
        adminEmail: '',
        adminPhone: '',
        adminPassword: '',
        planCode: plans[0]?.code || 'starter',
        startsAt: '',
        endsAt: '',
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleSaveLicense(event) {
    event.preventDefault();
    if (!editingSchool || !licenseForm) return;
    setBanner(null);
    try {
      const payload = compactObject({
        planCode: licenseForm.planCode,
        status: licenseForm.status,
        startsAt: toIsoOrUndefined(licenseForm.startsAt),
        endsAt: toIsoOrUndefined(licenseForm.endsAt),
        graceEndsAt: toIsoOrUndefined(licenseForm.graceEndsAt),
        maxStudents: Number(licenseForm.maxStudents),
        maxStorageMb: Number(licenseForm.maxStorageMb),
        featureFlags: licenseForm.featureFlags,
        statusReason: licenseForm.statusReason,
      });
      await updateLicense({ schoolId: editingSchool.id, ...payload }).unwrap();
      setBanner({ type: 'ok', text: `License updated and audited for ${editingSchool.name}.` });
      setEditingSchool(null);
      setLicenseForm(null);
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  function handleQuickStatus(school, nextStatus) {
    setStatusConfirm({ school, nextStatus });
  }

  async function confirmQuickStatus(reason) {
    if (!statusConfirm) return;
    const { school, nextStatus } = statusConfirm;
    setStatusConfirm(null);
    setBanner(null);
    try {
      await patchLicenseStatus({
        schoolId: school.id,
        ...compactObject({ status: nextStatus, statusReason: reason }),
      }).unwrap();
      setBanner({ type: 'ok', text: `${school.name} status set to ${nextStatus}.` });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleCreateAdmin(event) {
    event.preventDefault();
    if (!adminTargetSchool) return;
    setBanner(null);
    try {
      await createSchoolAdmin({
        schoolId: adminTargetSchool.id,
        ...compactObject(adminForm),
      }).unwrap();
      setBanner({ type: 'ok', text: `Added school admin "${adminForm.name}" for ${adminTargetSchool.name}.` });
      setAdminTargetSchool(null);
      setAdminForm({ name: '', email: '', phone: '', password: '' });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  function addCustomFeatureFlag() {
    const cleaned = customFlagName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!cleaned || !licenseForm) return;
    setLicenseForm((prev) => ({
      ...prev,
      featureFlags: { ...prev.featureFlags, [cleaned]: true },
    }));
    setCustomFlagName('');
  }

  const selectedPlan = licenseForm
    ? plans.find((p) => p.code === licenseForm.planCode)
    : null;
  const featureKeys = licenseForm
    ? collectFeatureKeys(selectedPlan?.features, licenseForm.featureFlags)
    : [];

  const filteredSchools = schools.filter((s) => {
    if (schoolStatusFilter === 'active' && s.license_status !== 'active') return false;
    if (schoolStatusFilter === 'suspended' && !['locked', 'expired'].includes(s.license_status)) return false;
    if (schoolStatusFilter === 'expiring' && !isExpiringWithin30Days(s)) return false;
    if (['grace', 'limited', 'locked', 'expired'].includes(schoolStatusFilter) && s.license_status !== schoolStatusFilter) {
      return false;
    }

    const q = searchText.trim().toLowerCase();
    if (!q) return true;
    return [s.name, s.code, s.slug, s.city, s.account_manager_name, s.primary_admin_name]
      .filter(Boolean)
      .some((val) => String(val).toLowerCase().includes(q));
  });

  const PAGE_SIZE = 10;
  const totalFiltered = filteredSchools.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedSchools = filteredSchools.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  if (detailSchoolId) {
    return (
      <section aria-label="School Profile">
        <SchoolDetailPanel
          schoolId={detailSchoolId}
          plans={plans}
          onClose={() => dispatch(setDetailSchoolId(''))}
          onEditLicense={(sch) => {
            dispatch(setDetailSchoolId(''));
            openLicenseEditor(sch);
          }}
          onQuickStatus={handleQuickStatus}
        />
      </section>
    );
  }

  if (createViewOpen) {
    return (
      <section aria-label="Create School Dedicated Flow">
        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <div className="sa-actions">
              <button type="button" className="sa-btn" onClick={() => setCreateViewOpen(false)}>
                <ArrowLeft size={15} aria-hidden="true" />
                Back to Schools
              </button>
              <div>
                <h1 style={{ margin: 0, fontSize: 20 }}>Register &amp; Provision New School</h1>
                <p className="sa-muted" style={{ margin: '3px 0 0' }}>
                  Full 3-step verification documents &amp; 48h passwordless admin invitations arrive in Phases 2 &amp; 4.
                </p>
              </div>
            </div>
          </div>

          {banner && (
            <div className={`sa-banner ${banner.type}`} role="status" aria-live="polite">
              {banner.text}
            </div>
          )}

          <form className="sa-form" onSubmit={handleCreateSchool}>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="cs-name">School Name</label>
                <input id="cs-name" required value={createForm.schoolName} onChange={(e) => setCreateForm({ ...createForm, schoolName: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-code">School Code</label>
                <input id="cs-code" required placeholder="e.g. DPS-PATNA" value={createForm.schoolCode} onChange={(e) => setCreateForm({ ...createForm, schoolCode: e.target.value.toUpperCase() })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-slug">Subdomain Slug</label>
                <input id="cs-slug" required placeholder="e.g. dps-patna" value={createForm.slug} onChange={(e) => setCreateForm({ ...createForm, slug: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-plan">Subscription Plan</label>
                <select id="cs-plan" value={createForm.planCode} onChange={(e) => setCreateForm({ ...createForm, planCode: e.target.value })}>
                  {plans.map((p) => (
                    <option key={p.code} value={p.code}>{p.name} ({p.default_max_students} students)</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="cs-board">Board</label>
                <input id="cs-board" value={createForm.board} onChange={(e) => setCreateForm({ ...createForm, board: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-city">City</label>
                <input id="cs-city" value={createForm.city} onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-state">State</label>
                <input id="cs-state" value={createForm.state} onChange={(e) => setCreateForm({ ...createForm, state: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-domain">Custom Domain (optional)</label>
                <input id="cs-domain" placeholder="erp.school.edu.in" value={createForm.customDomain} onChange={(e) => setCreateForm({ ...createForm, customDomain: e.target.value })} />
              </div>
            </div>

            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="cs-admin-name">Initial Admin Name</label>
                <input id="cs-admin-name" required value={createForm.adminName} onChange={(e) => setCreateForm({ ...createForm, adminName: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-admin-email">Admin Email</label>
                <input id="cs-admin-email" type="email" value={createForm.adminEmail} onChange={(e) => setCreateForm({ ...createForm, adminEmail: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-admin-phone">Admin Phone</label>
                <input id="cs-admin-phone" value={createForm.adminPhone} onChange={(e) => setCreateForm({ ...createForm, adminPhone: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-admin-pw">Temporary Admin Password (replaced by invite in Phase 4)</label>
                <input id="cs-admin-pw" type="password" required minLength={8} value={createForm.adminPassword} onChange={(e) => setCreateForm({ ...createForm, adminPassword: e.target.value })} />
              </div>
            </div>

            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="cs-starts">License Start (optional)</label>
                <input id="cs-starts" type="datetime-local" value={createForm.startsAt} onChange={(e) => setCreateForm({ ...createForm, startsAt: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="cs-ends">License End (optional)</label>
                <input id="cs-ends" type="datetime-local" value={createForm.endsAt} onChange={(e) => setCreateForm({ ...createForm, endsAt: e.target.value })} />
              </div>
            </div>

            <div className="sa-actions">
              <button type="submit" className="sa-btn primary" disabled={busy}>Create School</button>
              <button type="button" className="sa-btn" onClick={() => setCreateViewOpen(false)} disabled={busy}>Cancel</button>
            </div>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Schools, Handlers and Provided Features">
      {banner && (
        <div className={`sa-banner ${banner.type}`} role="status" aria-live="polite">
          {banner.text}
        </div>
      )}

      <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>Schools</h1>
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Click any school name or Details to open its complete School Profile page.
            </p>
          </div>
          <div className="sa-actions">
            <select
              aria-label="Filter schools by license status"
              value={schoolStatusFilter}
              onChange={(e) => {
                dispatch(setSchoolStatusFilter(e.target.value));
                setPage(1);
              }}
              style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              <option value="">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="expiring">Expiring (30d)</option>
              <option value="suspended">Suspended / Expired</option>
              <option value="grace">Grace</option>
              <option value="limited">Limited</option>
            </select>
            <input
              aria-label="Search schools, codes, handlers"
              placeholder="Search school / handler…"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              style={{ minHeight: 38, padding: '6px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            />
            <button type="button" className="sa-btn" onClick={onReload} disabled={loading || busy}>
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              className="sa-btn primary"
              onClick={() => setCreateViewOpen(true)}
              disabled={busy}
            >
              <Plus size={15} aria-hidden="true" />
              New School
            </button>
          </div>
        </div>

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>School &amp; Slug</th>
                <th>Account Handlers</th>
                <th>Provided Features</th>
                <th>Users</th>
                <th>Next Due &amp; Last Payment</th>
                <th>Health / Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedSchools.length === 0 ? (
                <tr>
                  <td colSpan={7} className="sa-muted">
                    {loading ? 'Loading schools…' : 'No matching tenant schools found.'}
                  </td>
                </tr>
              ) : (
                pagedSchools.map((school) => {
                  const enabledFeatures = extractFeatureEntries(school.feature_flags).filter((f) => f.enabled);
                  return (
                    <tr key={school.id}>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            dispatch(setSelectedSchoolId(school.id));
                            dispatch(setDetailSchoolId(school.id));
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            font: 'inherit',
                            fontWeight: 700,
                            color: 'var(--blue)',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          {school.name}
                        </button>
                        <div className="sa-muted">{school.code} · {school.slug || '—'}</div>
                        <div className="sa-muted">{[school.board, school.city, school.state].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td>
                        <div><strong>Mgr:</strong> {school.account_manager_name || 'Unassigned'}</div>
                        <div className="sa-muted">
                          <strong>Admin ({school.school_admins_count ?? 0}):</strong>{' '}
                          {school.primary_admin_name || '—'}
                          {school.primary_admin_contact ? ` (${school.primary_admin_contact})` : ''}
                        </div>
                      </td>
                      <td>
                        <div className="sa-muted" style={{ marginBottom: 4 }}>
                          {school.plan_name || school.plan_code || 'Unassigned'}
                        </div>
                        <div className="sa-chips">
                          {enabledFeatures.length === 0 ? (
                            <span className="sa-muted">—</span>
                          ) : (
                            enabledFeatures.map((f) => <span key={f.key} className="sa-chip">{f.key}</span>)
                          )}
                        </div>
                      </td>
                      <td>
                        <div><strong>{school.active_students ?? 0}</strong> / {school.max_students ?? '—'} students</div>
                        <div className="sa-muted">{school.active_teachers ?? 0}T · {school.active_staff ?? 0}St</div>
                      </td>
                      <td>
                        <div>
                          Due: <strong>{formatDateOnly(school.next_due_at || school.license_ends_at)}</strong>
                          {school.next_due_amount_paise != null ? ` (${formatInr(school.next_due_amount_paise)})` : ''}
                        </div>
                        <div className="sa-muted">
                          Last:{' '}
                          {school.last_paid_at
                            ? `${formatInr(school.last_amount_paise)} via ${paymentModeLabel(school.last_payment_mode)}`
                            : 'No purchase logged'}
                        </div>
                      </td>
                      <td>
                        <span className={`sa-badge ${statusTone(school.license_status)}`}>
                          {school.license_status || 'none'}
                        </span>
                        <div className="sa-muted" style={{ marginTop: 4 }}>
                          Tickets: {school.open_tickets_count ?? 0} · 7d Crashes: {school.crashes_7d_count ?? 0}
                        </div>
                      </td>
                      <td>
                        <div className="sa-actions">
                          <button
                            type="button"
                            className="sa-btn primary"
                            onClick={() => {
                              dispatch(setSelectedSchoolId(school.id));
                              dispatch(setDetailSchoolId(school.id));
                            }}
                          >
                            <Eye size={14} aria-hidden="true" />
                            Details
                          </button>
                          <button type="button" className="sa-btn" onClick={() => openLicenseEditor(school)} disabled={busy}>
                            <SlidersHorizontal size={14} aria-hidden="true" />
                            License
                          </button>
                          <button
                            type="button"
                            className="sa-btn"
                            onClick={() => {
                              setAdminTargetSchool(school);
                              setEditingSchool(null);
                            }}
                            disabled={busy}
                          >
                            <UserPlus size={14} aria-hidden="true" />
                            Admin
                          </button>
                          {school.license_status !== 'locked' ? (
                            <button type="button" className="sa-btn danger" onClick={() => handleQuickStatus(school, 'locked')} disabled={busy}>
                              <Lock size={14} aria-hidden="true" />
                              Suspend
                            </button>
                          ) : (
                            <button type="button" className="sa-btn primary" onClick={() => handleQuickStatus(school, 'active')} disabled={busy}>
                              Reactivate
                            </button>
                          )}
                          <button type="button" className="sa-btn" onClick={() => handleQuickStatus(school, 'limited')} disabled={busy}>
                            <ShieldAlert size={14} aria-hidden="true" />
                            Limit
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
        <PaginationControls totalItems={totalFiltered} page={safePage} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </div>

      <ConfirmDialog
        open={Boolean(statusConfirm)}
        title={statusConfirm ? `Change license status for ${statusConfirm.school.name}?` : ''}
        description={
          statusConfirm
            ? `This will mark "${statusConfirm.school.name}" as ${statusConfirm.nextStatus.toUpperCase()}. Historical records remain preserved.`
            : ''
        }
        confirmLabel={statusConfirm?.nextStatus === 'locked' ? 'Suspend School' : `Set ${statusConfirm?.nextStatus || 'status'}`}
        tone={statusConfirm?.nextStatus === 'locked' ? 'danger' : 'primary'}
        withReason
        reasonLabel="Audit Reason (min 3 chars)"
        defaultReason={statusConfirm?.nextStatus === 'locked' ? 'Overdue subscription invoice' : 'Manual owner adjustment'}
        minReasonLength={3}
        onConfirm={confirmQuickStatus}
        onCancel={() => setStatusConfirm(null)}
      />

      {editingSchool && licenseForm && (
        <form className="sa-card sa-form" onSubmit={handleSaveLicense}>
          <h3 style={{ margin: 0, fontSize: 17 }}>
            Edit License &amp; Provided Features — {editingSchool.name} ({editingSchool.code})
          </h3>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="lic-plan">Plan</label>
              <select id="lic-plan" value={licenseForm.planCode} onChange={(e) => handlePlanChange(e.target.value)}>
                {plans.map((p) => (
                  <option key={p.code} value={p.code}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="lic-status">Status</label>
              <select id="lic-status" value={licenseForm.status} onChange={(e) => setLicenseForm({ ...licenseForm, status: e.target.value })}>
                {LICENSE_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="lic-students">Max Students</label>
              <input id="lic-students" type="number" min={1} required value={licenseForm.maxStudents} onChange={(e) => setLicenseForm({ ...licenseForm, maxStudents: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="lic-storage">Max Storage (MB)</label>
              <input id="lic-storage" type="number" min={100} required value={licenseForm.maxStorageMb} onChange={(e) => setLicenseForm({ ...licenseForm, maxStorageMb: e.target.value })} />
            </div>
          </div>

          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="lic-start">Starts At</label>
              <input id="lic-start" type="datetime-local" required value={licenseForm.startsAt} onChange={(e) => setLicenseForm({ ...licenseForm, startsAt: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="lic-end">Ends At</label>
              <input id="lic-end" type="datetime-local" required value={licenseForm.endsAt} onChange={(e) => setLicenseForm({ ...licenseForm, endsAt: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="lic-grace">Grace Ends At (optional)</label>
              <input id="lic-grace" type="datetime-local" value={licenseForm.graceEndsAt} onChange={(e) => setLicenseForm({ ...licenseForm, graceEndsAt: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="lic-reason">Audit Reason (required for history)</label>
              <input id="lic-reason" required minLength={3} placeholder="e.g. Annual renewal extended" value={licenseForm.statusReason} onChange={(e) => setLicenseForm({ ...licenseForm, statusReason: e.target.value })} />
            </div>
          </div>

          <div className="sa-field">
            <label>Feature Flags</label>
            <div className="sa-checks">
              {featureKeys.map((flagKey) => (
                <label key={flagKey} className="sa-check">
                  <input
                    type="checkbox"
                    checked={Boolean(licenseForm.featureFlags[flagKey])}
                    onChange={(e) =>
                      setLicenseForm({
                        ...licenseForm,
                        featureFlags: { ...licenseForm.featureFlags, [flagKey]: e.target.checked },
                      })
                    }
                  />
                  <span>{flagKey}</span>
                </label>
              ))}
            </div>
            <div className="sa-actions" style={{ marginTop: 8 }}>
              <input
                aria-label="Add custom feature flag"
                placeholder="custom_flag_name"
                value={customFlagName}
                onChange={(e) => setCustomFlagName(e.target.value)}
                style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
              />
              <button type="button" className="sa-btn" onClick={addCustomFeatureFlag}>Add Flag</button>
            </div>
          </div>

          <div className="sa-actions">
            <button type="submit" className="sa-btn primary" disabled={busy}>Save License</button>
            <button type="button" className="sa-btn" onClick={() => { setEditingSchool(null); setLicenseForm(null); }} disabled={busy}>Cancel</button>
          </div>
        </form>
      )}

      {adminTargetSchool && (
        <form className="sa-card sa-form" onSubmit={handleCreateAdmin}>
          <h3 style={{ margin: 0, fontSize: 17 }}>
            Add School Admin — {adminTargetSchool.name}
          </h3>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="adm-name">Full Name</label>
              <input id="adm-name" required value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="adm-email">Email (optional if phone set)</label>
              <input id="adm-email" type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="adm-phone">Phone (optional if email set)</label>
              <input id="adm-phone" value={adminForm.phone} onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="adm-pw">Temporary Password (replaced by invite in Phase 4)</label>
              <input id="adm-pw" type="password" required minLength={8} value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} />
            </div>
          </div>
          <div className="sa-actions">
            <button type="submit" className="sa-btn primary" disabled={busy}>Create School Admin</button>
            <button type="button" className="sa-btn" onClick={() => setAdminTargetSchool(null)} disabled={busy}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
