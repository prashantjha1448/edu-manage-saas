import { useEffect, useState } from 'react';
import { ArrowLeft, Building2, CreditCard, ShieldAlert, UserCheck } from 'lucide-react';
import {
  formatApiError,
  useCreateSchoolAdminMutation,
  useGetSchoolDetailsQuery,
  useRecordPurchaseMutation,
  useUpdateAccountManagerMutation,
} from '../store/platformApi.js';
import {
  compactObject,
  extractFeatureEntries,
  formatDateTime,
  formatInr,
  paymentModeLabel,
  statusTone,
  toIsoOrUndefined,
} from '../utils/formatters.js';

export default function SchoolDetailPanel({ schoolId, plans, onClose, onEditLicense, onQuickStatus }) {
  const { data, isFetching, error } = useGetSchoolDetailsQuery(schoolId, { skip: !schoolId });

  const [updateAccountManager, { isLoading: savingManager }] = useUpdateAccountManagerMutation();
  const [recordPurchase, { isLoading: savingPurchase }] = useRecordPurchaseMutation();
  const [createSchoolAdmin, { isLoading: savingAdmin }] = useCreateSchoolAdminMutation();

  const [banner, setBanner] = useState(null);
  const [managerForm, setManagerForm] = useState({
    accountManagerName: '',
    accountManagerEmail: '',
    accountManagerPhone: '',
  });
  const [purchaseForm, setPurchaseForm] = useState({
    planCode: '',
    amountRupees: '',
    paymentMode: 'upi',
    paymentStatus: 'paid',
    paymentReference: '',
    nextDueAt: '',
    nextDueRupees: '',
    notes: '',
  });
  const [adminForm, setAdminForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
  });

  useEffect(() => {
    if (data?.school) {
      setManagerForm({
        accountManagerName: data.school.account_manager_name || '',
        accountManagerEmail: data.school.account_manager_email || '',
        accountManagerPhone: data.school.account_manager_phone || '',
      });
      setPurchaseForm((prev) => ({
        ...prev,
        planCode: data.school.plan_code || plans[0]?.code || 'starter',
      }));
    }
  }, [data, plans]);

  if (!schoolId) return null;
  if (isFetching && !data) {
    return <div className="sa-card">Loading school details…</div>;
  }
  if (error) {
    return (
      <div className="sa-card">
        <div className="sa-banner error">{formatApiError(error)}</div>
        <button type="button" className="sa-btn" onClick={onClose}>Back to Schools</button>
      </div>
    );
  }
  if (!data?.school) return null;

  const { school, admins = [], usage = {}, purchases = [], tickets = [], recentErrors = [] } = data;
  const featureEntries = extractFeatureEntries(school.feature_flags);

  async function handleManagerSubmit(event) {
    event.preventDefault();
    setBanner(null);
    try {
      await updateAccountManager({
        schoolId: school.id,
        ...compactObject(managerForm),
      }).unwrap();
      setBanner({ type: 'ok', text: `Updated account handler for ${school.name}.` });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handlePurchaseSubmit(event) {
    event.preventDefault();
    setBanner(null);
    try {
      const amountPaise = Math.round(Number(purchaseForm.amountRupees) * 100);
      const nextDueAmountPaise = purchaseForm.nextDueRupees
        ? Math.round(Number(purchaseForm.nextDueRupees) * 100)
        : undefined;
      await recordPurchase({
        schoolId: school.id,
        ...compactObject({
          planCode: purchaseForm.planCode,
          amountPaise,
          paymentMode: purchaseForm.paymentMode,
          paymentStatus: purchaseForm.paymentStatus,
          paymentReference: purchaseForm.paymentReference,
          nextDueAt: toIsoOrUndefined(purchaseForm.nextDueAt),
          nextDueAmountPaise,
          notes: purchaseForm.notes,
        }),
      }).unwrap();
      setBanner({ type: 'ok', text: 'Purchase / renewal payment recorded.' });
      setPurchaseForm((prev) => ({
        ...prev,
        amountRupees: '',
        paymentReference: '',
        nextDueAt: '',
        nextDueRupees: '',
        notes: '',
      }));
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleAdminSubmit(event) {
    event.preventDefault();
    setBanner(null);
    try {
      await createSchoolAdmin({
        schoolId: school.id,
        ...compactObject(adminForm),
      }).unwrap();
      setBanner({ type: 'ok', text: `Added school admin "${adminForm.name}".` });
      setAdminForm({ name: '', email: '', phone: '', password: '' });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  return (
    <div className="sa-card">
      <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="sa-actions">
          <button type="button" className="sa-btn" onClick={onClose}>
            <ArrowLeft size={15} aria-hidden="true" />
            All Schools
          </button>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>
              <Building2 size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              {school.name} ({school.code})
            </h2>
            <div className="sa-muted">
              Slug: {school.slug || '—'} · Domain: {school.custom_domain || '—'} ·{' '}
              {[school.board, school.city, school.state].filter(Boolean).join(' · ') || '—'}
            </div>
          </div>
        </div>
        <div className="sa-actions">
          <span className={`sa-badge ${statusTone(school.license_status)}`}>
            {school.license_status || 'unassigned'}
          </span>
          <button type="button" className="sa-btn" onClick={() => onEditLicense(school)}>
            Edit License &amp; Features
          </button>
          {school.license_status !== 'locked' ? (
            <button type="button" className="sa-btn danger" onClick={() => onQuickStatus(school, 'locked')}>
              Lock School
            </button>
          ) : (
            <button type="button" className="sa-btn primary" onClick={() => onQuickStatus(school, 'active')}>
              Unlock School
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className={`sa-banner ${banner.type}`} role="status">
          {banner.text}
        </div>
      )}

      <div className="sa-grid" style={{ marginBottom: 16 }}>
        <div className="sa-kpi">
          <span className="sa-muted">Software Users in This School</span>
          <strong>{usage.total_users ?? 0}</strong>
          <div className="sa-muted">
            {usage.active_students ?? 0}S · {usage.active_teachers ?? 0}T · {usage.active_staff ?? 0}St · {usage.active_parents ?? 0}P
          </div>
        </div>
        <div className="sa-kpi">
          <span className="sa-muted">Plan &amp; License Ends</span>
          <strong style={{ fontSize: 20 }}>{school.plan_name || school.plan_code || '—'}</strong>
          <div className="sa-muted">Ends: {formatDateTime(school.license_ends_at)}</div>
        </div>
        <div className="sa-kpi">
          <span className="sa-muted">Next Payment Due</span>
          <strong style={{ fontSize: 20 }}>{formatInr(school.next_due_amount_paise)}</strong>
          <div className="sa-muted">Due: {formatDateTime(school.next_due_at)}</div>
        </div>
        <div className="sa-kpi">
          <span className="sa-muted">Account Handled By (Our Team)</span>
          <strong style={{ fontSize: 18 }}>{school.account_manager_name || 'Unassigned'}</strong>
          <div className="sa-muted">{school.account_manager_email || school.account_manager_phone || 'Assign below'}</div>
        </div>
      </div>

      <div className="sa-subcard" style={{ marginBottom: 16 }}>
        <strong style={{ fontSize: 14 }}>Features Provided to {school.name}</strong>
        <div className="sa-chips" style={{ marginTop: 8 }}>
          {featureEntries.length === 0 ? (
            <span className="sa-muted">No feature flags configured yet.</span>
          ) : (
            featureEntries.map((f) => (
              <span key={f.key} className={`sa-chip ${f.enabled ? '' : 'off'}`}>
                {f.key}
              </span>
            ))
          )}
        </div>
      </div>

      <div className="sa-two-col">
        <div className="sa-subcard">
          <div className="sa-actions" style={{ marginBottom: 10 }}>
            <UserCheck size={16} aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 16 }}>Account Handler (Platform Owner Team)</h3>
          </div>
          <form className="sa-form" onSubmit={handleManagerSubmit}>
            <div className="sa-field">
              <label htmlFor="mgr-name">Handler Full Name</label>
              <input
                id="mgr-name"
                required
                placeholder="e.g. Riya Sharma"
                value={managerForm.accountManagerName}
                onChange={(e) => setManagerForm({ ...managerForm, accountManagerName: e.target.value })}
              />
            </div>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="mgr-email">Handler Email</label>
                <input
                  id="mgr-email"
                  type="email"
                  value={managerForm.accountManagerEmail}
                  onChange={(e) => setManagerForm({ ...managerForm, accountManagerEmail: e.target.value })}
                />
              </div>
              <div className="sa-field">
                <label htmlFor="mgr-phone">Handler Phone</label>
                <input
                  id="mgr-phone"
                  value={managerForm.accountManagerPhone}
                  onChange={(e) => setManagerForm({ ...managerForm, accountManagerPhone: e.target.value })}
                />
              </div>
            </div>
            <button type="submit" className="sa-btn primary" disabled={savingManager}>
              Save Account Handler
            </button>
          </form>
        </div>

        <div className="sa-subcard">
          <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>School-Side Admins ({admins.length})</h3>
          <div className="sa-table-wrap" style={{ marginBottom: 12 }}>
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {admins.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="sa-muted">No school admin assigned yet.</td>
                  </tr>
                ) : (
                  admins.map((a) => (
                    <tr key={a.id}>
                      <td><strong>{a.name}</strong></td>
                      <td>{a.email || a.phone || '—'}</td>
                      <td>
                        <span className={`sa-badge ${a.is_active ? 'ok' : 'danger'}`}>
                          {a.is_active ? 'active' : 'inactive'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <form className="sa-form" onSubmit={handleAdminSubmit}>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="det-adm-name">New Admin Name</label>
                <input id="det-adm-name" required value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="det-adm-email">Email</label>
                <input id="det-adm-email" type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="det-adm-phone">Phone</label>
                <input id="det-adm-phone" value={adminForm.phone} onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="det-adm-pw">Password</label>
                <input id="det-adm-pw" type="password" required minLength={8} value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} />
              </div>
            </div>
            <button type="submit" className="sa-btn" disabled={savingAdmin}>
              Add School Admin
            </button>
          </form>
        </div>
      </div>

      <div className="sa-subcard" style={{ marginBottom: 16 }}>
        <div className="sa-actions" style={{ marginBottom: 10 }}>
          <CreditCard size={16} aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16 }}>Purchase History &amp; Next Due ({purchases.length})</h3>
        </div>
        <div className="sa-table-wrap" style={{ marginBottom: 14 }}>
          <table className="sa-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Mode</th>
                <th>Reference</th>
                <th>Paid At</th>
                <th>Next Due</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="sa-muted">No purchases recorded for this school yet.</td>
                </tr>
              ) : (
                purchases.map((p) => (
                  <tr key={p.id}>
                    <td className="sa-mono">{p.invoice_number}</td>
                    <td>{p.plan_name || p.plan_code || '—'}</td>
                    <td><strong>{formatInr(p.amount_paise)}</strong></td>
                    <td><span className="sa-badge">{paymentModeLabel(p.payment_mode)}</span></td>
                    <td className="sa-mono">{p.payment_reference || '—'}</td>
                    <td>{formatDateTime(p.paid_at)}</td>
                    <td>{formatDateTime(p.next_due_at)}</td>
                    <td><span className={`sa-badge ${statusTone(p.payment_status)}`}>{p.payment_status}</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <form className="sa-form" onSubmit={handlePurchaseSubmit}>
          <strong style={{ fontSize: 14 }}>Record Purchase / Renewal Payment</strong>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="det-pay-plan">Plan</label>
              <select
                id="det-pay-plan"
                value={purchaseForm.planCode}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, planCode: e.target.value })}
              >
                {plans.map((p) => (
                  <option key={p.code} value={p.code}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="det-pay-amt">Amount (INR)</label>
              <input
                id="det-pay-amt"
                type="number"
                min={0}
                step="0.01"
                required
                placeholder="24999"
                value={purchaseForm.amountRupees}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, amountRupees: e.target.value })}
              />
            </div>
            <div className="sa-field">
              <label htmlFor="det-pay-mode">Payment Mode</label>
              <select
                id="det-pay-mode"
                value={purchaseForm.paymentMode}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, paymentMode: e.target.value })}
              >
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="det-pay-ref">UTR / Txn / Receipt #</label>
              <input
                id="det-pay-ref"
                placeholder="UTR / Receipt Ref"
                value={purchaseForm.paymentReference}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, paymentReference: e.target.value })}
              />
            </div>
          </div>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="det-next-due">Next Due Date (optional)</label>
              <input
                id="det-next-due"
                type="datetime-local"
                value={purchaseForm.nextDueAt}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, nextDueAt: e.target.value })}
              />
            </div>
            <div className="sa-field">
              <label htmlFor="det-next-amt">Next Due Amount (INR, optional)</label>
              <input
                id="det-next-amt"
                type="number"
                min={0}
                step="0.01"
                value={purchaseForm.nextDueRupees}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, nextDueRupees: e.target.value })}
              />
            </div>
            <div className="sa-field">
              <label htmlFor="det-pay-notes">Notes (optional)</label>
              <input
                id="det-pay-notes"
                value={purchaseForm.notes}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, notes: e.target.value })}
              />
            </div>
          </div>
          <button type="submit" className="sa-btn primary" disabled={savingPurchase}>
            Record Payment
          </button>
        </form>
      </div>

      <div className="sa-two-col" style={{ marginBottom: 0 }}>
        <div className="sa-subcard">
          <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>School Support Tickets ({tickets.length})</h3>
          {tickets.length === 0 ? (
            <p className="sa-muted" style={{ margin: 0 }}>No tickets raised by this school.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
              {tickets.map((t) => (
                <li key={t.id} style={{ marginBottom: 6 }}>
                  <span className={`sa-badge ${statusTone(t.status)}`}>{t.status}</span>{' '}
                  <span className={`sa-badge ${statusTone(t.priority)}`}>{t.priority}</span>{' '}
                  <strong>{t.subject}</strong> — {t.description}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="sa-subcard">
          <div className="sa-actions" style={{ marginBottom: 8 }}>
            <ShieldAlert size={15} aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 15 }}>Recent Software Errors / Crashes ({recentErrors.length})</h3>
          </div>
          {recentErrors.length === 0 ? (
            <p className="sa-muted" style={{ margin: 0 }}>No crash or error events recorded for this school.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
              {recentErrors.slice(0, 8).map((ev) => (
                <li key={ev.id} style={{ marginBottom: 6 }}>
                  <span className={`sa-badge ${ev.status_code >= 500 ? 'danger' : 'warn'}`}>{ev.status_code}</span>{' '}
                  <span className="sa-mono">{ev.method} {ev.route}</span> — {ev.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
