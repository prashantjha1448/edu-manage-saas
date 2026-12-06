import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { CreditCard, Plus, RefreshCw } from 'lucide-react';
import { selectPlatformAuth } from '../store/authSlice.js';
import PaginationControls from './PaginationControls.jsx';
import PlansModulesPanel from './PlansModulesPanel.jsx';
import {
  formatApiError,
  useGetPurchasesQuery,
  useRecordPurchaseMutation,
} from '../store/platformApi.js';
import {
  compactObject,
  formatDateTime,
  formatInr,
  paymentModeLabel,
  statusTone,
  toIsoOrUndefined,
} from '../utils/formatters.js';

export default function PurchasesPanel({ schools, plans }) {
  const { selectedSchoolId } = useSelector(selectPlatformAuth);
  const [subTab, setSubTab] = useState('purchases');
  const [schoolFilter, setSchoolFilter] = useState(selectedSchoolId || '');
  const [modeFilter, setModeFilter] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setSchoolFilter(selectedSchoolId || '');
    setPage(1);
  }, [selectedSchoolId]);
  const [showForm, setShowForm] = useState(false);
  const [banner, setBanner] = useState(null);

  const [form, setForm] = useState({
    schoolId: schools[0] ? String(schools[0].id) : '',
    planCode: plans[0]?.code || 'starter',
    amountRupees: '',
    paymentMode: 'upi',
    paymentStatus: 'paid',
    paymentReference: '',
    billingPeriodStart: '',
    billingPeriodEnd: '',
    nextDueAt: '',
    nextDueRupees: '',
    notes: '',
  });

  const { data: purchases = [], isFetching, error, refetch } = useGetPurchasesQuery({
    schoolId: schoolFilter,
    paymentMode: modeFilter,
  });
  const [recordPurchase, { isLoading: saving }] = useRecordPurchaseMutation();

  async function handleSubmit(event) {
    event.preventDefault();
    const targetSchoolId = form.schoolId || (schools[0] ? String(schools[0].id) : '');
    if (!targetSchoolId) return;
    setBanner(null);
    try {
      await recordPurchase({
        schoolId: targetSchoolId,
        ...compactObject({
          planCode: form.planCode,
          amountPaise: Math.round(Number(form.amountRupees) * 100),
          paymentMode: form.paymentMode,
          paymentStatus: form.paymentStatus,
          paymentReference: form.paymentReference,
          billingPeriodStart: toIsoOrUndefined(form.billingPeriodStart),
          billingPeriodEnd: toIsoOrUndefined(form.billingPeriodEnd),
          nextDueAt: toIsoOrUndefined(form.nextDueAt),
          nextDueAmountPaise: form.nextDueRupees
            ? Math.round(Number(form.nextDueRupees) * 100)
            : undefined,
          notes: form.notes,
        }),
      }).unwrap();
      setBanner({ type: 'ok', text: 'Purchase payment saved and next due schedule updated.' });
      setShowForm(false);
      setForm((prev) => ({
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

  const PAGE_SIZE = 15;
  const totalPages = Math.max(1, Math.ceil(purchases.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedPurchases = purchases.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section aria-label="Billing, Licenses, Plans and Modules" className="sa-stack">
      <div className="sa-subnav" role="tablist" aria-label="Billing and Licenses sub-navigation">
        {[
          { id: 'purchases', label: 'Purchases & Next Due' },
          { id: 'plans', label: 'Subscription Plans' },
          { id: 'modules', label: 'Module Registry' },
          { id: 'reminders', label: 'Renewal Reminders' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={subTab === item.id}
            className={`sa-subtab ${subTab === item.id ? 'active' : ''}`}
            onClick={() => setSubTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {subTab !== 'purchases' ? (
        <PlansModulesPanel mode={subTab} plans={plans} />
      ) : (
        <>
          {banner && <div className={`sa-banner ${banner.type}`} role="status">{banner.text}</div>}
          {error && <div className="sa-banner error" role="alert">{formatApiError(error)}</div>}

          <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>
              <CreditCard size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Purchase History, Payment Modes &amp; Next Due
            </h2>
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Track all school payments across UPI, Card, Cash, and Bank Transfer along with upcoming renewal dues.
            </p>
          </div>
          <div className="sa-actions">
            <select
              aria-label="Filter purchases by school"
              value={schoolFilter}
              onChange={(e) => {
                setSchoolFilter(e.target.value);
                setPage(1);
              }}
              style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              <option value="">All Schools</option>
              {schools.map((s) => (
                <option key={s.id} value={String(s.id)}>{s.name} ({s.code})</option>
              ))}
            </select>
            <select
              aria-label="Filter purchases by payment mode"
              value={modeFilter}
              onChange={(e) => {
                setModeFilter(e.target.value);
                setPage(1);
              }}
              style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              <option value="">All Payment Modes</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
            <button type="button" className="sa-btn" onClick={refetch} disabled={isFetching || saving}>
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              className="sa-btn primary"
              disabled={schools.length === 0 || saving}
              onClick={() => setShowForm((v) => !v)}
            >
              <Plus size={15} aria-hidden="true" />
              {showForm ? 'Close' : 'Record Payment'}
            </button>
          </div>
        </div>

        {showForm && (
          <form className="sa-form" onSubmit={handleSubmit} style={{ marginBottom: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="pur-school">School</label>
                <select
                  id="pur-school"
                  required
                  value={form.schoolId || (schools[0] ? String(schools[0].id) : '')}
                  onChange={(e) => setForm({ ...form, schoolId: e.target.value })}
                >
                  {schools.map((s) => (
                    <option key={s.id} value={String(s.id)}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>
              <div className="sa-field">
                <label htmlFor="pur-plan">Plan</label>
                <select id="pur-plan" value={form.planCode} onChange={(e) => setForm({ ...form, planCode: e.target.value })}>
                  {plans.map((p) => (
                    <option key={p.code} value={p.code}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="sa-field">
                <label htmlFor="pur-amt">Amount (INR)</label>
                <input id="pur-amt" type="number" min={0} step="0.01" required value={form.amountRupees} onChange={(e) => setForm({ ...form, amountRupees: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="pur-mode">Payment Mode</label>
                <select id="pur-mode" value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
            </div>

            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="pur-ref">Payment Reference / UTR / Receipt</label>
                <input id="pur-ref" value={form.paymentReference} onChange={(e) => setForm({ ...form, paymentReference: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="pur-next-due">Next Due Date (optional)</label>
                <input id="pur-next-due" type="datetime-local" value={form.nextDueAt} onChange={(e) => setForm({ ...form, nextDueAt: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="pur-next-amt">Next Due Amount (INR, optional)</label>
                <input id="pur-next-amt" type="number" min={0} step="0.01" value={form.nextDueRupees} onChange={(e) => setForm({ ...form, nextDueRupees: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="pur-notes">Notes (optional)</label>
                <input id="pur-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
            </div>

            <div className="sa-actions">
              <button type="submit" className="sa-btn primary" disabled={saving}>Save Payment</button>
              <button type="button" className="sa-btn" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </form>
        )}

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>School</th>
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
              {pagedPurchases.length === 0 ? (
                <tr>
                  <td colSpan={9} className="sa-muted">
                    {isFetching ? 'Loading purchases…' : 'No purchase history recorded yet.'}
                  </td>
                </tr>
              ) : (
                pagedPurchases.map((p) => (
                  <tr key={p.id}>
                    <td className="sa-mono">{p.invoice_number}</td>
                    <td>
                      <strong>{p.school_name}</strong>
                      <div className="sa-muted">{p.school_code}</div>
                    </td>
                    <td>{p.plan_name || p.plan_code || '—'}</td>
                    <td><strong>{formatInr(p.amount_paise)}</strong></td>
                    <td><span className="sa-badge">{paymentModeLabel(p.payment_mode)}</span></td>
                    <td className="sa-mono">{p.payment_reference || '—'}</td>
                    <td>{formatDateTime(p.paid_at)}</td>
                    <td>{formatDateTime(p.next_due_at || p.current_next_due_at)}</td>
                    <td><span className={`sa-badge ${statusTone(p.payment_status)}`}>{p.payment_status}</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationControls
          totalItems={purchases.length}
          page={safePage}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
        </>
      )}
    </section>
  );
}
