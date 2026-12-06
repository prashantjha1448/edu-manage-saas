import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { CreditCard, FileText, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { selectPlatformAuth } from '../store/authSlice.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import PaginationControls from './PaginationControls.jsx';
import PlansModulesPanel from './PlansModulesPanel.jsx';
import {
  formatApiError,
  useGetPurchasesQuery,
  useIssuePurchaseRefundMutation,
  useLazyGetPurchaseInvoiceQuery,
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
  const [triggerInvoice, { isFetching: loadingInvoice }] = useLazyGetPurchaseInvoiceQuery();
  const [issueRefund, { isLoading: refunding }] = useIssuePurchaseRefundMutation();
  const [invoicePreview, setInvoicePreview] = useState(null);
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundConfirmOpen, setRefundConfirmOpen] = useState(false);
  const [refundForm, setRefundForm] = useState({ amountRupees: '', reference: '' });

  async function handleOpenInvoice(purchaseId) {
    setBanner(null);
    try {
      const inv = await triggerInvoice(purchaseId).unwrap();
      setInvoicePreview(inv);
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  function startRefund(purchase) {
    const remainingPaise =
      Number(purchase.amount_paise || 0) - Number(purchase.refund_amount_paise || 0);
    setRefundTarget(purchase);
    setRefundConfirmOpen(false);
    setRefundForm({
      amountRupees: (remainingPaise / 100).toFixed(2),
      reference: `REF-${purchase.invoice_number}`,
    });
  }

  async function confirmRefund(reason) {
    if (!refundTarget) return;
    const target = refundTarget;
    setRefundConfirmOpen(false);
    setRefundTarget(null);
    setBanner(null);
    try {
      const refundAmountPaise = Math.round(Number(refundForm.amountRupees) * 100);
      await issueRefund({
        purchaseId: target.id,
        refundAmountPaise,
        refundReference: refundForm.reference.trim(),
        reason,
      }).unwrap();
      setBanner({
        type: 'ok',
        text: `Refund recorded for invoice ${target.invoice_number} and audited.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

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

        {invoicePreview && (
          <div className="sa-subcard" style={{ marginBottom: 16 }}>
            <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>
                Tax Invoice (SAC {invoicePreview.sac_code || '998314'}) — {invoicePreview.invoice_number}
              </strong>
              <div className="sa-actions">
                <button
                  type="button"
                  className="sa-btn"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify(invoicePreview, null, 2)], {
                      type: 'application/json',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${invoicePreview.invoice_number}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Download JSON
                </button>
                <button type="button" className="sa-btn" onClick={() => setInvoicePreview(null)}>
                  Close Invoice
                </button>
              </div>
            </div>
            <div className="sa-form-row" style={{ fontSize: 13 }}>
              <div>
                <div><strong>Seller:</strong> {invoicePreview.platform_legal_name}</div>
                <div className="sa-muted">
                  State: {invoicePreview.platform_state} · GSTIN: {invoicePreview.platform_gstin || 'Unregistered / Pending'}
                </div>
              </div>
              <div>
                <div><strong>Bill To:</strong> {invoicePreview.school_name} ({invoicePreview.school_code})</div>
                <div className="sa-muted">
                  State: {invoicePreview.school_state || '—'} · School GSTIN: {invoicePreview.school_gstin || 'N/A'}
                </div>
              </div>
              <div>
                <div><strong>Taxable Value:</strong> {formatInr(invoicePreview.taxable_amount_paise)}</div>
                <div className="sa-muted">
                  {Number(invoicePreview.igst_paise || 0) > 0
                    ? `IGST (${(invoicePreview.gst_rate_bps || 1800) / 100}%): ${formatInr(invoicePreview.igst_paise)}`
                    : `CGST: ${formatInr(invoicePreview.cgst_paise)} · SGST: ${formatInr(invoicePreview.sgst_paise)}`}
                </div>
                <div><strong>Total:</strong> {formatInr(invoicePreview.amount_paise)}</div>
              </div>
            </div>
            {Number(invoicePreview.refund_amount_paise || 0) > 0 && (
              <div className="sa-banner warn" style={{ marginTop: 8 }}>
                Refunded {formatInr(invoicePreview.refund_amount_paise)} (Ref: {invoicePreview.refund_reference}) — {invoicePreview.refund_reason}
              </div>
            )}
          </div>
        )}

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>School</th>
                <th>Plan</th>
                <th>Amount &amp; GST</th>
                <th>Mode</th>
                <th>Paid / Next Due</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedPurchases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="sa-muted">
                    {isFetching ? 'Loading purchases…' : 'No purchase history recorded yet.'}
                  </td>
                </tr>
              ) : (
                pagedPurchases.map((p) => {
                  const canRefund =
                    p.payment_status !== 'failed' &&
                    Number(p.amount_paise || 0) > Number(p.refund_amount_paise || 0);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="sa-mono">{p.invoice_number}</div>
                        <div className="sa-muted">{p.payment_reference || '—'}</div>
                      </td>
                      <td>
                        <strong>{p.school_name}</strong>
                        <div className="sa-muted">{p.school_code}</div>
                      </td>
                      <td>{p.plan_name || p.plan_code || '—'}</td>
                      <td>
                        <strong>{formatInr(p.amount_paise)}</strong>
                        <div className="sa-muted" style={{ fontSize: 11.5 }}>
                          {Number(p.igst_paise || 0) > 0
                            ? `IGST: ${formatInr(p.igst_paise)}`
                            : Number(p.cgst_paise || 0) > 0
                              ? `CGST+SGST: ${formatInr(Number(p.cgst_paise) + Number(p.sgst_paise))}`
                              : '18% GST incl.'}
                        </div>
                        {Number(p.refund_amount_paise || 0) > 0 && (
                          <div className="sa-muted" style={{ fontSize: 11.5 }}>
                            Refunded: {formatInr(p.refund_amount_paise)}
                          </div>
                        )}
                      </td>
                      <td><span className="sa-badge">{paymentModeLabel(p.payment_mode)}</span></td>
                      <td>
                        <div>{formatDateTime(p.paid_at)}</div>
                        <div className="sa-muted">Due: {formatDateTime(p.next_due_at || p.current_next_due_at)}</div>
                      </td>
                      <td><span className={`sa-badge ${statusTone(p.payment_status)}`}>{p.payment_status}</span></td>
                      <td>
                        <div className="sa-actions">
                          <button
                            type="button"
                            className="sa-btn"
                            disabled={loadingInvoice}
                            onClick={() => handleOpenInvoice(p.id)}
                          >
                            <FileText size={13} aria-hidden="true" />
                            GST Invoice
                          </button>
                          {canRefund && (
                            <button
                              type="button"
                              className="sa-btn danger"
                              disabled={refunding}
                              onClick={() => startRefund(p)}
                            >
                              <RotateCcw size={13} aria-hidden="true" />
                              Refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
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
          {refundTarget && (
            <div className="sa-card">
              <strong style={{ display: 'block', marginBottom: 8 }}>
                Refund Parameters — {refundTarget.invoice_number} ({refundTarget.school_name})
              </strong>
              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="ref-amt">Refund Amount (INR)</label>
                  <input
                    id="ref-amt"
                    type="number"
                    min={1}
                    step="0.01"
                    value={refundForm.amountRupees}
                    onChange={(e) => setRefundForm({ ...refundForm, amountRupees: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label htmlFor="ref-utr">Refund Reference / UTR</label>
                  <input
                    id="ref-utr"
                    value={refundForm.reference}
                    onChange={(e) => setRefundForm({ ...refundForm, reference: e.target.value })}
                  />
                </div>
              </div>
              <div className="sa-actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="sa-btn danger"
                  disabled={!refundForm.amountRupees || !refundForm.reference.trim()}
                  onClick={() => setRefundConfirmOpen(true)}
                >
                  Continue to Confirm Refund
                </button>
                <button type="button" className="sa-btn" onClick={() => setRefundTarget(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          <ConfirmDialog
            open={Boolean(refundTarget && refundConfirmOpen)}
            title={refundTarget ? `Issue refund for ${refundTarget.invoice_number}?` : ''}
            description={
              refundTarget
                ? `Amount: INR ${refundForm.amountRupees} · Reference: ${refundForm.reference}`
                : ''
            }
            confirmLabel="Issue Audited Refund"
            tone="danger"
            withReason
            reasonLabel="Mandatory Refund Reason (min 5 chars)"
            defaultReason="Duplicate payment / subscription adjustment"
            minReasonLength={5}
            onConfirm={confirmRefund}
            onCancel={() => setRefundConfirmOpen(false)}
          />
        </>
      )}
    </section>
  );
}
