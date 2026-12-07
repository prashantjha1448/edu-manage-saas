import { useState } from 'react';
import { BellRing, Layers, PackagePlus, RefreshCw, Send } from 'lucide-react';
import {
  formatApiError,
  useCreatePlanMutation,
  useDispatchRenewalRemindersMutation,
  useGetModulesQuery,
  useGetRenewalRemindersQuery,
  useUpdatePlanMutation,
  useUpsertModuleMutation,
} from '../store/platformApi.js';
import {
  compactObject,
  formatDateTime,
  formatInr,
  statusTone,
  toIsoOrUndefined,
  toLocalInputValue,
} from '../utils/formatters.js';

export default function PlansModulesPanel({ mode = 'plans', plans = [] }) {
  const [banner, setBanner] = useState(null);

  const { data: modules = [], isFetching: loadingMods, refetch: refetchMods } = useGetModulesQuery();
  const {
    data: remindersData = { due: [], logs: [] },
    isFetching: loadingReminders,
    refetch: refetchReminders,
  } = useGetRenewalRemindersQuery();

  const [createPlan, { isLoading: creatingPlan }] = useCreatePlanMutation();
  const [updatePlan, { isLoading: updatingPlan }] = useUpdatePlanMutation();
  const [upsertModule, { isLoading: savingModule }] = useUpsertModuleMutation();
  const [dispatchReminders, { isLoading: dispatching }] = useDispatchRenewalRemindersMutation();

  const busy = creatingPlan || updatingPlan || savingModule || dispatching;

  const [planFormOpen, setPlanFormOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState(null);
  const [planForm, setPlanForm] = useState({
    code: '',
    name: '',
    description: '',
    priceInr: '19999',
    billingCycle: 'annual',
    defaultMaxStudents: '500',
    maxTeachers: '40',
    maxAdmins: '3',
    defaultMaxStorageMb: '5120',
    features: {},
    reason: '',
  });

  const [modFormOpen, setModFormOpen] = useState(false);
  const [modForm, setModForm] = useState({
    code: '',
    name: '',
    description: '',
    category: 'core',
    availabilityStatus: 'ga',
    releaseAt: '',
    dependsOn: '',
    isActive: true,
    reason: '',
  });

  function openNewPlanForm() {
    const initialFeatures = {};
    for (const m of modules) {
      initialFeatures[m.code] = m.category === 'core';
    }
    setEditingPlanId(null);
    setPlanForm({
      code: '',
      name: '',
      description: '',
      priceInr: '24999',
      billingCycle: 'annual',
      defaultMaxStudents: '1000',
      maxTeachers: '75',
      maxAdmins: '5',
      defaultMaxStorageMb: '10240',
      features: initialFeatures,
      reason: '',
    });
    setPlanFormOpen(true);
  }

  function openEditPlanForm(plan) {
    setEditingPlanId(plan.id);
    setPlanForm({
      code: plan.code,
      name: plan.name,
      description: plan.description || '',
      priceInr: String(Math.round(Number(plan.price_paise || 0) / 100)),
      billingCycle: plan.billing_cycle || 'annual',
      defaultMaxStudents: String(plan.default_max_students || 500),
      maxTeachers: String(plan.max_teachers || 50),
      maxAdmins: String(plan.max_admins || 3),
      defaultMaxStorageMb: String(plan.default_max_storage_mb || 5120),
      features: { ...(plan.features || {}) },
      reason: '',
    });
    setPlanFormOpen(true);
  }

  async function handleSavePlan(event) {
    event.preventDefault();
    setBanner(null);
    try {
      const base = {
        name: planForm.name.trim(),
        description: planForm.description.trim() || null,
        pricePaise: Math.round(Number(planForm.priceInr || 0) * 100),
        billingCycle: planForm.billingCycle,
        defaultMaxStudents: Number(planForm.defaultMaxStudents),
        maxTeachers: Number(planForm.maxTeachers),
        maxAdmins: Number(planForm.maxAdmins),
        defaultMaxStorageMb: Number(planForm.defaultMaxStorageMb),
        features: planForm.features,
      };
      if (editingPlanId) {
        await updatePlan({
          planId: editingPlanId,
          ...base,
          reason: planForm.reason.trim(),
        }).unwrap();
        setBanner({ type: 'ok', text: `Updated subscription plan "${planForm.name}".` });
      } else {
        await createPlan({
          ...base,
          code: planForm.code.trim().toLowerCase(),
        }).unwrap();
        setBanner({ type: 'ok', text: `Created configurable plan "${planForm.name}".` });
      }
      setPlanFormOpen(false);
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  function openEditModule(mod) {
    setModForm({
      code: mod.code,
      name: mod.name,
      description: mod.description || '',
      category: mod.category || 'core',
      availabilityStatus: mod.availability_status || 'ga',
      releaseAt: toLocalInputValue(mod.release_at),
      dependsOn: mod.depends_on || '',
      isActive: mod.is_active !== false,
      reason: '',
    });
    setModFormOpen(true);
  }

  async function handleSaveModule(event) {
    event.preventDefault();
    setBanner(null);
    try {
      await upsertModule(
        compactObject({
          code: modForm.code.trim().toLowerCase(),
          name: modForm.name.trim(),
          description: modForm.description.trim() || null,
          category: modForm.category,
          availabilityStatus: modForm.availabilityStatus,
          releaseAt: toIsoOrUndefined(modForm.releaseAt) ?? null,
          dependsOn: modForm.dependsOn.trim() || null,
          isActive: modForm.isActive,
          reason: modForm.reason.trim() || undefined,
        })
      ).unwrap();
      setBanner({ type: 'ok', text: `Saved module registry entry "${modForm.code}".` });
      setModFormOpen(false);
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleDispatchReminders() {
    setBanner(null);
    try {
      const res = await dispatchReminders().unwrap();
      setBanner({
        type: 'ok',
        text: `Processed 30/14/7/1-day renewal reminders: ${res?.dispatchedCount ?? 0} new notification(s) queued.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  return (
    <div className="sa-stack">
      {banner && (
        <div className={`sa-banner ${banner.type}`} role="status" aria-live="polite">
          {banner.text}
        </div>
      )}

      {mode === 'plans' && (
        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 19 }}>
                <Layers size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                Configurable &amp; Custom Subscription Plans
              </h2>
              <p className="sa-muted" style={{ margin: '4px 0 0' }}>
                Configure standard or custom school pricing, billing cycles, and student/teacher/admin/storage limits. Historical configurations remain preserved in license history.
              </p>
            </div>
            <button type="button" className="sa-btn primary" onClick={openNewPlanForm} disabled={busy}>
              <PackagePlus size={15} aria-hidden="true" />
              New Plan
            </button>
          </div>

          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Plan / Code</th>
                  <th>Price &amp; Cycle</th>
                  <th>Seat Limits (S / T / A)</th>
                  <th>Storage Limit</th>
                  <th>Included Modules</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                      <div className="sa-muted sa-mono">{p.code}</div>
                    </td>
                    <td>
                      <strong>{formatInr(p.price_paise)}</strong>
                      <div className="sa-muted">{p.billing_cycle || 'annual'}</div>
                    </td>
                    <td>
                      {p.default_max_students}S · {p.max_teachers ?? 50}T · {p.max_admins ?? 3}A
                    </td>
                    <td>{p.default_max_storage_mb} MB</td>
                    <td>
                      <div className="sa-chips">
                        {Object.entries(p.features || {})
                          .filter(([, v]) => Boolean(v))
                          .map(([k]) => (
                            <span key={k} className="sa-chip">{k}</span>
                          ))}
                      </div>
                    </td>
                    <td>
                      <button type="button" className="sa-btn" onClick={() => openEditPlanForm(p)}>
                        Configure
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {planFormOpen && (
            <form className="sa-form" onSubmit={handleSavePlan} style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
              <h3 style={{ margin: 0, fontSize: 17 }}>
                {editingPlanId ? `Edit Plan "${planForm.name}"` : 'Create Subscription Plan'}
              </h3>
              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="pl-code">Plan Code</label>
                  <input id="pl-code" required disabled={Boolean(editingPlanId)} placeholder="e.g. campus_pro" value={planForm.code} onChange={(e) => setPlanForm({ ...planForm, code: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="pl-name">Plan Name</label>
                  <input id="pl-name" required value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="pl-price">Price (INR)</label>
                  <input id="pl-price" type="number" min={0} required value={planForm.priceInr} onChange={(e) => setPlanForm({ ...planForm, priceInr: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="pl-cycle">Billing Cycle</label>
                  <select id="pl-cycle" value={planForm.billingCycle} onChange={(e) => setPlanForm({ ...planForm, billingCycle: e.target.value })}>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annual</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
              </div>
              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="pl-stu">Student Limit</label>
                  <input id="pl-stu" type="number" min={1} required value={planForm.defaultMaxStudents} onChange={(e) => setPlanForm({ ...planForm, defaultMaxStudents: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="pl-tea">Teacher Limit</label>
                  <input id="pl-tea" type="number" min={1} required value={planForm.maxTeachers} onChange={(e) => setPlanForm({ ...planForm, maxTeachers: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="pl-adm">Admin Limit</label>
                  <input id="pl-adm" type="number" min={1} required value={planForm.maxAdmins} onChange={(e) => setPlanForm({ ...planForm, maxAdmins: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="pl-sto">Storage Limit (MB)</label>
                  <input id="pl-sto" type="number" min={100} required value={planForm.defaultMaxStorageMb} onChange={(e) => setPlanForm({ ...planForm, defaultMaxStorageMb: e.target.value })} />
                </div>
              </div>
              {editingPlanId && (
                <div className="sa-field">
                  <label htmlFor="pl-reason">Audit Reason *</label>
                  <input id="pl-reason" required minLength={3} value={planForm.reason} onChange={(e) => setPlanForm({ ...planForm, reason: e.target.value })} />
                </div>
              )}
              <div className="sa-field">
                <label>Available Modules</label>
                <div className="sa-actions">
                  {modules.map((m) => (
                    <label key={m.code} className="sa-chip" style={{ cursor: 'pointer', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(planForm.features[m.code])}
                        onChange={(e) =>
                          setPlanForm((prev) => ({
                            ...prev,
                            features: { ...prev.features, [m.code]: e.target.checked },
                          }))
                        }
                      />
                      {m.name} ({m.code})
                    </label>
                  ))}
                </div>
              </div>
              <div className="sa-actions">
                <button type="submit" className="sa-btn primary" disabled={busy}>Save Plan</button>
                <button type="button" className="sa-btn" onClick={() => setPlanFormOpen(false)}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}

      {mode === 'modules' && (
        <div className="sa-card">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 19 }}>Central Module Registry &amp; Feature Releases</h2>
              <p className="sa-muted" style={{ margin: '4px 0 0' }}>
                Manage availability status (GA, Beta, Scheduled Release, Disabled) and module dependencies. Enforced in backend middleware.
              </p>
            </div>
            <div className="sa-actions">
              <button type="button" className="sa-btn" onClick={refetchMods} disabled={loadingMods}>
                <RefreshCw size={14} aria-hidden="true" />
                Refresh
              </button>
              <button
                type="button"
                className="sa-btn primary"
                onClick={() => {
                  setModForm({
                    code: '',
                    name: '',
                    description: '',
                    category: 'core',
                    availabilityStatus: 'ga',
                    releaseAt: '',
                    dependsOn: '',
                    isActive: true,
                    reason: '',
                  });
                  setModFormOpen(true);
                }}
              >
                <PackagePlus size={14} aria-hidden="true" />
                Register Module
              </button>
            </div>
          </div>

          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Module ID</th>
                  <th>Name &amp; Description</th>
                  <th>Category</th>
                  <th>Availability</th>
                  <th>Dependencies</th>
                  <th>Release Schedule</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {modules.map((m) => (
                  <tr key={m.code}>
                    <td className="sa-mono">{m.code}</td>
                    <td>
                      <strong>{m.name}</strong>
                      <div className="sa-muted">{m.description || '—'}</div>
                    </td>
                    <td>{m.category}</td>
                    <td>
                      <span className={`sa-badge ${statusTone(m.availability_status === 'ga' ? 'active' : m.availability_status === 'disabled' ? 'locked' : 'grace')}`}>
                        {m.availability_status}
                      </span>
                    </td>
                    <td className="sa-mono">{m.depends_on || '—'}</td>
                    <td className="sa-muted">{formatDateTime(m.release_at)}</td>
                    <td>
                      <button type="button" className="sa-btn" onClick={() => openEditModule(m)}>
                        Configure
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {modFormOpen && (
            <form className="sa-form" onSubmit={handleSaveModule} style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
              <h3 style={{ margin: 0, fontSize: 17 }}>Save Module Registry Entry</h3>
              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="mod-code">Module Code</label>
                  <input id="mod-code" required placeholder="e.g. library" value={modForm.code} onChange={(e) => setModForm({ ...modForm, code: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="mod-name">Module Name</label>
                  <input id="mod-name" required value={modForm.name} onChange={(e) => setModForm({ ...modForm, name: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="mod-cat">Category</label>
                  <select id="mod-cat" value={modForm.category} onChange={(e) => setModForm({ ...modForm, category: e.target.value })}>
                    <option value="core">Core</option>
                    <option value="academic">Academic</option>
                    <option value="finance">Finance</option>
                    <option value="operations">Operations</option>
                    <option value="analytics">Analytics</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div className="sa-field">
                  <label htmlFor="mod-avail">Availability Status</label>
                  <select id="mod-avail" value={modForm.availabilityStatus} onChange={(e) => setModForm({ ...modForm, availabilityStatus: e.target.value })}>
                    <option value="ga">GA (Live)</option>
                    <option value="beta">Beta</option>
                    <option value="scheduled">Scheduled Release</option>
                    <option value="deprecated">Deprecated</option>
                    <option value="disabled">Disabled Globally</option>
                  </select>
                </div>
              </div>
              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="mod-dep">Depends On (optional module code)</label>
                  <input id="mod-dep" placeholder="academics" value={modForm.dependsOn} onChange={(e) => setModForm({ ...modForm, dependsOn: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="mod-rel">Scheduled Release Time (optional)</label>
                  <input id="mod-rel" type="datetime-local" value={modForm.releaseAt} onChange={(e) => setModForm({ ...modForm, releaseAt: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="mod-desc">Description</label>
                  <input id="mod-desc" value={modForm.description} onChange={(e) => setModForm({ ...modForm, description: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="mod-reason">Audit Note</label>
                  <input id="mod-reason" value={modForm.reason} onChange={(e) => setModForm({ ...modForm, reason: e.target.value })} />
                </div>
              </div>
              <div className="sa-actions">
                <button type="submit" className="sa-btn primary" disabled={busy}>Save Module</button>
                <button type="button" className="sa-btn" onClick={() => setModFormOpen(false)}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}

      {mode === 'reminders' && (
        <div className="sa-stack">
          <div className="sa-card">
            <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 19 }}>
                  <BellRing size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                  Renewal Reminders (30, 14, 7 &amp; 1 Day Before Expiry)
                </h2>
                <p className="sa-muted" style={{ margin: '4px 0 0' }}>
                  Automated reminder tracking deduplicated per license expiry window.
                </p>
              </div>
              <div className="sa-actions">
                <button type="button" className="sa-btn" onClick={refetchReminders} disabled={loadingReminders}>
                  <RefreshCw size={14} aria-hidden="true" />
                  Refresh
                </button>
                <button type="button" className="sa-btn primary" onClick={handleDispatchReminders} disabled={busy}>
                  <Send size={14} aria-hidden="true" />
                  Dispatch Due Reminders
                </button>
              </div>
            </div>

            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>School</th>
                    <th>Plan &amp; Status</th>
                    <th>Expires At</th>
                    <th>Reminder Window</th>
                    <th>Billing Recipient</th>
                    <th>Reminder Log</th>
                  </tr>
                </thead>
                <tbody>
                  {(remindersData.due || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="sa-muted">No licenses expiring within the next 30 days.</td>
                    </tr>
                  ) : (
                    remindersData.due.map((r) => (
                      <tr key={r.license_id}>
                        <td><strong>{r.school_name}</strong> <span className="sa-muted">({r.school_code})</span></td>
                        <td>{r.plan_name || '—'} · <span className={`sa-badge ${statusTone(r.license_status)}`}>{r.license_status}</span></td>
                        <td className="sa-muted">{formatDateTime(r.ends_at)}</td>
                        <td><span className="sa-badge warn">{r.reminderWindowDays}d before expiry</span></td>
                        <td>{r.recipient_email || 'No email'}</td>
                        <td>
                          <span className={`sa-badge ${r.window_notified ? 'ok' : 'warn'}`}>
                            {r.window_notified ? 'Sent' : 'Due Now'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="sa-card">
            <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>Dispatched Reminder Logs</h3>
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>Sent At</th>
                    <th>School</th>
                    <th>Window</th>
                    <th>Recipient</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(remindersData.logs || []).length === 0 ? (
                    <tr><td colSpan={5} className="sa-muted">No renewal reminders dispatched yet.</td></tr>
                  ) : (
                    remindersData.logs.map((log) => (
                      <tr key={log.id}>
                        <td className="sa-muted">{formatDateTime(log.sent_at)}</td>
                        <td>{log.school_name} ({log.school_code})</td>
                        <td>{log.reminder_window_days}d window</td>
                        <td>{log.recipient_email || '—'}</td>
                        <td><span className="sa-badge ok">{log.status}</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
