import { useState } from 'react';
import { Printer, Receipt, RotateCcw } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { PaginationBar, SectionHeader, StatCard, StatusPill } from './AdminUiPrimitives.jsx';

const toInr = (paise) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN')}`;

export default function Phase7FinancePayroll({ schoolId }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState('dues');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [receipt, setReceipt] = useState(null);

  const yearsQ = useAdminQuery(() => adminErpApi.listAcademicYears(schoolId, { limit: 20 }), [schoolId]);
  const classesQ = useAdminQuery(() => adminErpApi.listClasses(schoolId, { limit: 100, activeOnly: 'true' }), [schoolId]);
  const teachersQ = useAdminQuery(() => adminErpApi.listTeachers(schoolId, { limit: 100 }), [schoolId]);
  const staffQ = useAdminQuery(() => adminErpApi.listStaff(schoolId, { limit: 100 }), [schoolId]);

  const headsQ = useAdminQuery(() => adminErpApi.listFeeHeads(schoolId), [schoolId]);
  const structsQ = useAdminQuery(() => adminErpApi.listFeeStructures(schoolId), [schoolId]);
  const duesQ = useAdminQuery(() => adminErpApi.listDues(schoolId, { page, search }), [schoolId, page, search]);
  const paymentsQ = useAdminQuery(() => adminErpApi.listPayments(schoolId, { page, search }), [schoolId, page, search]);
  const expensesQ = useAdminQuery(() => adminErpApi.listExpenses(schoolId, { page, search }), [schoolId, page, search]);
  const payrollQ = useAdminQuery(() => adminErpApi.listPayroll(schoolId, { page }), [schoolId, page]);
  const daybookQ = useAdminQuery(() => adminErpApi.getDaybook(schoolId), [schoolId]);

  const [headForm, setHeadForm] = useState({ name: '', code: '' });
  const [structForm, setStructForm] = useState({ academicYearId: '', classId: '', name: 'Tuition Fee', amountInr: 2500, frequency: 'monthly' });
  const [invForm, setInvForm] = useState({ feeStructureId: '', periodLabel: new Date().toISOString().slice(0, 7), dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) });
  const [expForm, setExpForm] = useState({ category: 'Utilities', title: '', amountInr: 1000, expenseDate: new Date().toISOString().slice(0, 10), paymentMode: 'bank_transfer' });
  const [salForm, setSalForm] = useState({ empType: 'teacher', teacherId: '', staffId: '', salaryYear: new Date().getFullYear(), salaryMonth: new Date().getMonth() + 1, basicInr: 25000, allowancesInr: 2000, deductionsInr: 500 });

  const years = yearsQ.data?.items || [];
  const classes = classesQ.data?.items || [];
  const teachers = teachersQ.data?.items || teachersQ.data || [];
  const staff = staffQ.data?.items || staffQ.data || [];

  async function run(fn, msg, reloadFn) {
    try {
      const res = await fn();
      pushToast(msg);
      await reloadFn?.();
      return res;
    } catch (err) {
      pushToast(err.message, { type: 'error' });
      return null;
    }
  }

  return (
    <div>
      <SectionHeader
        title="Fees, Payroll, Expenses & Daybook"
        subtitle="Manage fee heads, class fee structures, discounts/fines, fee collection with printable receipts, refunds, expenses & payroll."
      />

      <div className="apple-tabs" role="tablist">
        {[
          ['dues', 'Dues & Collect Fee'],
          ['structures', 'Heads & Structures'],
          ['payments', 'Receipts & Refunds'],
          ['expenses', 'Expenses'],
          ['payroll', 'Basic Payroll'],
          ['daybook', 'Daybook'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={subTab === id} onClick={() => { setSubTab(id); setPage(1); }}>
            {label}
          </button>
        ))}
      </div>

      {receipt && (
        <div className="apple-card" style={{ marginBottom: '1rem', borderColor: 'var(--apple-accent)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontFamily: 'var(--apple-font)' }}><Receipt size={17} aria-hidden="true" /> Fee Receipt — {receipt.receipt_number}</h2>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button type="button" className="apple-btn apple-btn-primary apple-btn-sm no-print" onClick={() => window.print()}><Printer size={14} aria-hidden="true" /> Print Receipt PDF</button>
              <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm no-print" onClick={() => setReceipt(null)}>Close</button>
            </div>
          </div>
          <p><strong>Student:</strong> {receipt.student_name || `#${receipt.student_id}`} • <strong>Amount Paid:</strong> {toInr(receipt.amount_paise)} • <strong>Mode:</strong> {receipt.payment_mode || 'cash'}</p>
        </div>
      )}

      {subTab === 'dues' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="apple-card">
            <input className="apple-input" style={{ maxWidth: 280, marginBottom: '0.75rem' }} placeholder="Search student dues..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Student fee dues">
              <table className="apple-table">
                <thead><tr><th>Student</th><th>Fee & Period</th><th>Balance Due</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {(duesQ.data?.items || []).map((d) => (
                    <tr key={d.id}>
                      <td><strong>{d.student_name}</strong> ({d.class_name})</td>
                      <td>{d.fee_name} • {d.period_label}</td>
                      <td><strong>{toInr(d.balance_paise)}</strong></td>
                      <td><StatusPill status={d.status} /></td>
                      <td style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {Number(d.balance_paise) > 0 && (
                          <>
                            <button
                              type="button"
                              className="apple-btn apple-btn-primary apple-btn-sm"
                              onClick={async () => {
                                const res = await run(
                                  () => adminErpApi.collectFee(schoolId, { studentFeeId: d.id, amountPaise: Number(d.balance_paise), paymentMode: 'cash' }),
                                  'Fee collected & receipt issued!',
                                  () => Promise.all([duesQ.reload(), paymentsQ.reload(), daybookQ.reload()])
                                );
                                if (res?.data?.receipt) {
                                  setReceipt({ ...res.data.receipt, student_name: d.student_name, payment_mode: 'cash' });
                                }
                              }}
                            >
                              Collect Full (Cash)
                            </button>
                            <button
                              type="button"
                              className="apple-btn apple-btn-ghost apple-btn-sm"
                              onClick={() => run(() => adminErpApi.adjustDue(schoolId, d.id, { discountPaise: Number(d.discount_paise) + 10000 }), '₹100 discount applied.', duesQ.reload)}
                            >
                              -₹100 Discount
                            </button>
                            <button
                              type="button"
                              className="apple-btn apple-btn-ghost apple-btn-sm"
                              onClick={() => run(() => adminErpApi.adjustDue(schoolId, d.id, { lateFeePaise: Number(d.late_fee_paise) + 5000 }), '₹50 fine added.', duesQ.reload)}
                            >
                              +₹50 Fine
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar meta={duesQ.data?.meta} onPageChange={setPage} />
          </div>
        </div>
      )}

      {subTab === 'structures' && (
        <div className="apple-grid-2">
          <div style={{ display: 'grid', gap: '1rem', alignContent: 'start' }}>
            <form className="apple-card apple-form-grid" onSubmit={(e) => { e.preventDefault(); run(() => adminErpApi.createFeeHead(schoolId, headForm), 'Fee head added.', headsQ.reload); }}>
              <div className="apple-field"><label>Fee Head</label><input className="apple-input" required value={headForm.name} onChange={(e) => setHeadForm({ ...headForm, name: e.target.value })} placeholder="Library Fee" /></div>
              <div className="apple-field"><label>Code</label><input className="apple-input" required value={headForm.code} onChange={(e) => setHeadForm({ ...headForm, code: e.target.value.toUpperCase() })} placeholder="LIB" /></div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Add Head</button></div>
            </form>

            <form
              className="apple-card apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  () =>
                    adminErpApi.createFeeStructure(schoolId, {
                      academicYearId: Number(structForm.academicYearId),
                      classId: Number(structForm.classId),
                      name: structForm.name,
                      amountPaise: Math.round(Number(structForm.amountInr) * 100),
                      frequency: structForm.frequency,
                    }),
                  'Fee structure saved.',
                  structsQ.reload
                );
              }}
            >
              <div className="apple-field"><label>Year</label><select className="apple-select" required value={structForm.academicYearId} onChange={(e) => setStructForm({ ...structForm, academicYearId: e.target.value })}><option value="">Select</option>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></div>
              <div className="apple-field"><label>Class</label><select className="apple-select" required value={structForm.classId} onChange={(e) => setStructForm({ ...structForm, classId: e.target.value })}><option value="">Select</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div className="apple-field"><label>Fee Name</label><input className="apple-input" required value={structForm.name} onChange={(e) => setStructForm({ ...structForm, name: e.target.value })} /></div>
              <div className="apple-field"><label>Amount (INR)</label><input type="number" className="apple-input" required value={structForm.amountInr} onChange={(e) => setStructForm({ ...structForm, amountInr: e.target.value })} /></div>
              <div className="apple-field"><label>Frequency</label><select className="apple-select" value={structForm.frequency} onChange={(e) => setStructForm({ ...structForm, frequency: e.target.value })}><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option><option value="one_time">One Time</option></select></div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Save Structure</button></div>
            </form>
          </div>

          <div style={{ display: 'grid', gap: '1rem', alignContent: 'start' }}>
            <form
              className="apple-card apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => adminErpApi.generateInvoices(schoolId, invForm), 'Invoices generated for active class students.', duesQ.reload);
              }}
            >
              <div className="apple-field">
                <label>Fee Structure</label>
                <select className="apple-select" required value={invForm.feeStructureId} onChange={(e) => setInvForm({ ...invForm, feeStructureId: e.target.value })}>
                  <option value="">Select Structure</option>
                  {(structsQ.data || []).map((st) => <option key={st.id} value={st.id}>{st.class_name} — {st.name} ({toInr(st.amount_paise)})</option>)}
                </select>
              </div>
              <div className="apple-field"><label>Period Label</label><input className="apple-input" required value={invForm.periodLabel} onChange={(e) => setInvForm({ ...invForm, periodLabel: e.target.value })} /></div>
              <div className="apple-field"><label>Due Date</label><input type="date" className="apple-input" required value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} /></div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Generate Class Invoices</button></div>
            </form>

            <div className="apple-card">
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Fee structures">
                <table className="apple-table">
                  <thead><tr><th>Class</th><th>Fee</th><th>Amount</th><th>Frequency</th></tr></thead>
                  <tbody>
                    {(structsQ.data || []).map((st) => (
                      <tr key={st.id}><td>{st.class_name}</td><td><strong>{st.name}</strong></td><td>{toInr(st.amount_paise)}</td><td>{st.frequency}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'payments' && (
        <div className="apple-card">
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Fee payments and receipts">
            <table className="apple-table">
              <thead><tr><th>Receipt</th><th>Student</th><th>Amount</th><th>Mode</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {(paymentsQ.data?.items || []).map((p) => (
                  <tr key={p.id}>
                    <td><code>{p.receipt_number || `#${p.id}`}</code></td>
                    <td><strong>{p.student_name}</strong></td>
                    <td>{toInr(p.amount_paise)}</td>
                    <td>{p.payment_mode}</td>
                    <td><StatusPill status={p.status} /></td>
                    <td style={{ display: 'flex', gap: '0.35rem' }}>
                      <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setReceipt(p)}>Print</button>
                      {p.status === 'captured' && (
                        <button type="button" className="apple-btn apple-btn-danger apple-btn-sm" onClick={() => run(() => adminErpApi.refundPayment(schoolId, p.id, { reason: 'Admin refund' }), 'Payment refunded.', () => Promise.all([paymentsQ.reload(), duesQ.reload(), daybookQ.reload()]))}>
                          <RotateCcw size={13} aria-hidden="true" /> Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'expenses' && (
        <div className="apple-grid-2">
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => adminErpApi.createExpense(schoolId, { ...expForm, amountPaise: Math.round(Number(expForm.amountInr) * 100) }),
                'Expense recorded.',
                () => Promise.all([expensesQ.reload(), daybookQ.reload()])
              );
            }}
          >
            <div className="apple-field"><label>Category</label><input className="apple-input" required value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} /></div>
            <div className="apple-field"><label>Title</label><input className="apple-input" required value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} placeholder="Electricity Bill" /></div>
            <div className="apple-field"><label>Amount (INR)</label><input type="number" className="apple-input" required value={expForm.amountInr} onChange={(e) => setExpForm({ ...expForm, amountInr: e.target.value })} /></div>
            <div className="apple-field"><label>Date</label><input type="date" className="apple-input" required value={expForm.expenseDate} onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Record Expense</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Expenses list">
              <table className="apple-table">
                <thead><tr><th>Date</th><th>Title</th><th>Category</th><th>Amount</th><th>Action</th></tr></thead>
                <tbody>
                  {(expensesQ.data?.items || []).map((ex) => (
                    <tr key={ex.id}>
                      <td>{String(ex.expense_date).slice(0, 10)}</td>
                      <td><strong>{ex.title}</strong></td>
                      <td>{ex.category}</td>
                      <td>{toInr(ex.amount_paise)}</td>
                      <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.deleteExpense(schoolId, ex.id), 'Expense removed.', () => Promise.all([expensesQ.reload(), daybookQ.reload()]))}>Delete</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'payroll' && (
        <div className="apple-grid-2">
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  adminErpApi.createSalarySlip(schoolId, {
                    teacherId: salForm.empType === 'teacher' ? Number(salForm.teacherId) : null,
                    staffId: salForm.empType === 'staff' ? Number(salForm.staffId) : null,
                    salaryYear: Number(salForm.salaryYear),
                    salaryMonth: Number(salForm.salaryMonth),
                    basicPaise: Math.round(Number(salForm.basicInr) * 100),
                    allowancesPaise: Math.round(Number(salForm.allowancesInr) * 100),
                    deductionsPaise: Math.round(Number(salForm.deductionsInr) * 100),
                  }),
                'Salary slip issued.',
                payrollQ.reload
              );
            }}
          >
            <div className="apple-field"><label>Employee Group</label><select className="apple-select" value={salForm.empType} onChange={(e) => setSalForm({ ...salForm, empType: e.target.value })}><option value="teacher">Teacher</option><option value="staff">Staff</option></select></div>
            {salForm.empType === 'teacher' ? (
              <div className="apple-field"><label>Teacher</label><select className="apple-select" required value={salForm.teacherId} onChange={(e) => setSalForm({ ...salForm, teacherId: e.target.value })}><option value="">Select</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name || t.full_name}</option>)}</select></div>
            ) : (
              <div className="apple-field"><label>Staff</label><select className="apple-select" required value={salForm.staffId} onChange={(e) => setSalForm({ ...salForm, staffId: e.target.value })}><option value="">Select</option>{staff.map((st) => <option key={st.id} value={st.id}>{st.full_name}</option>)}</select></div>
            )}
            <div className="apple-field"><label>Basic (INR)</label><input type="number" className="apple-input" value={salForm.basicInr} onChange={(e) => setSalForm({ ...salForm, basicInr: e.target.value })} /></div>
            <div className="apple-field"><label>Allowances</label><input type="number" className="apple-input" value={salForm.allowancesInr} onChange={(e) => setSalForm({ ...salForm, allowancesInr: e.target.value })} /></div>
            <div className="apple-field"><label>Deductions</label><input type="number" className="apple-input" value={salForm.deductionsInr} onChange={(e) => setSalForm({ ...salForm, deductionsInr: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Issue Salary Slip</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Payroll slips">
              <table className="apple-table">
                <thead><tr><th>Slip</th><th>Employee</th><th>Net Pay</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {(payrollQ.data?.items || []).map((sl) => (
                    <tr key={sl.id}>
                      <td><code>{sl.slip_number}</code></td>
                      <td><strong>{sl.employee_name}</strong> ({sl.salary_month}/{sl.salary_year})</td>
                      <td>{toInr(sl.net_paise)}</td>
                      <td><StatusPill status={sl.status} /></td>
                      <td>
                        {sl.status !== 'paid' && (
                          <button type="button" className="apple-btn apple-btn-primary apple-btn-sm" onClick={() => run(() => adminErpApi.paySalarySlip(schoolId, sl.id, { paymentMode: 'bank_transfer', paymentReference: `NEFT-${sl.id}` }), 'Salary marked paid.', () => Promise.all([payrollQ.reload(), daybookQ.reload()]))}>
                            Mark Paid
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'daybook' && (
        <div className="apple-grid-stats">
          <StatCard label="Fee Inflows (30d)" value={toInr(daybookQ.data?.feeInflowPaise)} hint={`${daybookQ.data?.counts?.fees || 0} captured payments`} />
          <StatCard label="School Expenses (30d)" value={toInr(daybookQ.data?.expenseOutflowPaise)} hint={`${daybookQ.data?.counts?.expenses || 0} bills`} />
          <StatCard label="Payroll Paid (30d)" value={toInr(daybookQ.data?.payrollOutflowPaise)} hint={`${daybookQ.data?.counts?.payroll || 0} slips`} />
          <StatCard label="Net Cash Balance" value={toInr(daybookQ.data?.netBalancePaise)} hint="Inflows minus outflows" />
        </div>
      )}
    </div>
  );
}
