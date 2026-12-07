import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import {
  assertClassAndSectionInSchool,
  assertInSchool,
  paginatedResponse,
  parseListQuery,
  writeAdminAudit,
} from './shared.js';

const router = Router({ mergeParams: true });
router.use(
  requireFeature('fees'),
  requireAnyPermission(
    'finance.view',
    'finance.fees.collect',
    'finance.fees.refund',
    'finance.expenses.create',
    'finance.expenses.approve',
    'finance.payroll.verify',
    'finance.reports.view',
    'fees.manage'
  )
);

const feeHeadSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(30),
  description: z.string().trim().max(255).nullable().optional(),
});

const feeStructureSchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  classId: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(100),
  amountPaise: z.coerce.number().int().positive(),
  frequency: z.enum(['one_time', 'monthly', 'quarterly', 'annual']),
  dueDay: z.coerce.number().int().min(1).max(28).nullable().optional(),
});

const generateClassInvoicesSchema = z.object({
  feeStructureId: z.coerce.number().int().positive(),
  periodLabel: z.string().trim().min(2).max(40),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const adjustmentSchema = z.object({
  discountPaise: z.coerce.number().int().min(0).optional(),
  lateFeePaise: z.coerce.number().int().min(0).optional(),
});

const collectFeeSchema = z.object({
  studentFeeId: z.coerce.number().int().positive(),
  amountPaise: z.coerce.number().int().positive(),
  paymentMode: z.enum(['cash', 'upi', 'card', 'netbanking', 'razorpay']).default('cash'),
  referenceNo: z.string().trim().max(100).nullable().optional(),
});

const refundSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});

const expenseSchema = z.object({
  category: z.string().trim().min(2).max(50),
  title: z.string().trim().min(2).max(150),
  amountPaise: z.coerce.number().int().positive(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paymentMode: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'card']).default('bank_transfer'),
  vendorName: z.string().trim().max(120).nullable().optional(),
  referenceNo: z.string().trim().max(100).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

const salarySlipSchema = z.object({
  teacherId: z.coerce.number().int().positive().nullable().optional(),
  staffId: z.coerce.number().int().positive().nullable().optional(),
  salaryYear: z.coerce.number().int().min(2000).max(2100),
  salaryMonth: z.coerce.number().int().min(1).max(12),
  basicPaise: z.coerce.number().int().min(0),
  allowancesPaise: z.coerce.number().int().min(0).default(0),
  deductionsPaise: z.coerce.number().int().min(0).default(0),
  notes: z.string().trim().max(300).nullable().optional(),
});

// ── Fee Heads ──
router.get('/heads', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM fee_heads WHERE school_id = $1 ORDER BY id DESC`,
    [req.schoolId]
  );
  res.json({ success: true, data: rows });
});

router.post('/heads', async (req, res) => {
  const body = feeHeadSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO fee_heads (school_id, name, code, description) VALUES ($1, $2, $3, $4) RETURNING *`,
    [req.schoolId, body.name, body.code.toUpperCase(), body.description ?? null]
  );
  await writeAdminAudit({ req, entityType: 'fee_head', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

// ── Fee Structures & Bulk Invoice Assignment ──
router.get('/structures', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT fs.*, ay.name AS academic_year_name, c.name AS class_name
     FROM fee_structures fs
     JOIN academic_years ay ON ay.id = fs.academic_year_id
     JOIN classes c ON c.id = fs.class_id
     WHERE fs.school_id = $1
     ORDER BY c.display_order ASC, fs.name ASC`,
    [req.schoolId]
  );
  res.json({ success: true, data: rows });
});

router.post('/structures', async (req, res) => {
  const body = feeStructureSchema.parse(req.body);
  await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  await assertClassAndSectionInSchool({
    schoolId: req.schoolId,
    classId: body.classId,
    requireActive: true,
  });
  const { rows } = await pool.query(
    `INSERT INTO fee_structures (school_id, academic_year_id, class_id, name, amount_paise, frequency, due_day)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [req.schoolId, body.academicYearId, body.classId, body.name, body.amountPaise, body.frequency, body.dueDay ?? null]
  );
  await writeAdminAudit({ req, entityType: 'fee_structure', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.post('/invoices/generate', async (req, res) => {
  const body = generateClassInvoicesSchema.parse(req.body);
  const fsRow = await assertInSchool('fee_structures', body.feeStructureId, req.schoolId, 'Fee structure');
  const { rows: enrollments } = await pool.query(
    `SELECT id AS enrollment_id, student_id
     FROM enrollments
     WHERE school_id = $1 AND academic_year_id = $2 AND class_id = $3 AND status = 'active'`,
    [req.schoolId, fsRow.academic_year_id, fsRow.class_id]
  );
  let generated = 0;
  for (const enr of enrollments) {
    const ins = await pool.query(
      `INSERT INTO student_fees
        (school_id, student_id, enrollment_id, fee_structure_id, period_label, base_amount_paise, due_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       ON CONFLICT (enrollment_id, fee_structure_id, period_label) DO NOTHING
       RETURNING id`,
      [req.schoolId, enr.student_id, enr.enrollment_id, fsRow.id, body.periodLabel, fsRow.amount_paise, body.dueDate]
    );
    if (ins.rows[0]) generated += 1;
  }
  await writeAdminAudit({ req, entityType: 'student_fee_batch', entityId: fsRow.id, action: 'generate_invoices', metadata: { ...body, generated } });
  res.status(201).json({ success: true, data: { generatedCount: generated, totalStudents: enrollments.length } });
});

// ── Dues List (Paginated, Search, Filter) + Discount/Fine ──
router.get('/dues', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE sf.school_id = $1';
  if (req.query.status) {
    params.push(String(req.query.status));
    where += ` AND sf.status = $${params.length}`;
  }
  if (req.query.classId) {
    params.push(Number(req.query.classId));
    where += ` AND e.class_id = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (s.full_name ILIKE $${params.length} OR s.scholar_number ILIKE $${params.length} OR fs.name ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total
       FROM student_fees sf
       JOIN students s ON s.id = sf.student_id
       JOIN enrollments e ON e.id = sf.enrollment_id
       JOIN fee_structures fs ON fs.id = sf.fee_structure_id
       ${where}`,
      params
    ),
    pool.query(
      `SELECT sf.*, s.full_name AS student_name, s.scholar_number, c.name AS class_name,
              fs.name AS fee_name,
              (sf.base_amount_paise - sf.discount_paise + sf.late_fee_paise - sf.paid_paise) AS balance_paise
       FROM student_fees sf
       JOIN students s ON s.id = sf.student_id
       JOIN enrollments e ON e.id = sf.enrollment_id
       JOIN classes c ON c.id = e.class_id
       JOIN fee_structures fs ON fs.id = sf.fee_structure_id
       ${where}
       ORDER BY CASE WHEN sf.status IN ('pending', 'partial') THEN 0 ELSE 1 END, sf.due_date ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.patch('/dues/:feeId/adjust', async (req, res) => {
  const feeId = Number(req.params.feeId);
  const fee = await assertInSchool('student_fees', feeId, req.schoolId, 'Fee invoice');
  const body = adjustmentSchema.parse(req.body);
  const nextDiscount = body.discountPaise ?? Number(fee.discount_paise);
  const nextLate = body.lateFeePaise ?? Number(fee.late_fee_paise);
  const netDue = Number(fee.base_amount_paise) - nextDiscount + nextLate;
  if (nextDiscount > Number(fee.base_amount_paise) || Number(fee.paid_paise) > netDue) {
    throw new ApiError(400, 'Discount or fine adjustment invalid against already paid amount');
  }
  const nextStatus =
    Number(fee.paid_paise) >= netDue ? 'paid' : Number(fee.paid_paise) > 0 ? 'partial' : 'pending';
  const { rows } = await pool.query(
    `UPDATE student_fees
     SET discount_paise = $3, late_fee_paise = $4, status = $5, updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [feeId, req.schoolId, nextDiscount, nextLate, nextStatus]
  );
  await writeAdminAudit({ req, entityType: 'student_fee', entityId: feeId, action: 'adjust_discount_fine', metadata: body });
  res.json({ success: true, data: rows[0] });
});

// ── Collect Fee & Issue Receipt + Payments / Refunds ──
router.post('/collect', requireAnyPermission('finance.fees.collect', 'fees.manage'), async (req, res) => {
  const body = collectFeeSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const fee = await assertInSchool('student_fees', body.studentFeeId, req.schoolId, 'Fee invoice', client);
    const netDue = Number(fee.base_amount_paise) - Number(fee.discount_paise) + Number(fee.late_fee_paise);
    const remaining = netDue - Number(fee.paid_paise);
    if (body.amountPaise > remaining) {
      throw new ApiError(400, `Payment exceeds remaining balance (${remaining} paise)`);
    }
    const idemp = `adm-${fee.id}-${crypto.randomUUID()}`;
    const { rows: payRows } = await client.query(
      `INSERT INTO payments
        (school_id, student_id, student_fee_id, amount_paise, payment_mode, provider, idempotency_key, reference_no, status, collected_by, paid_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'captured', $9, NOW())
       RETURNING *`,
      [
        req.schoolId,
        fee.student_id,
        fee.id,
        body.amountPaise,
        body.paymentMode,
        body.paymentMode === 'razorpay' ? 'razorpay' : 'offline',
        idemp,
        body.referenceNo ?? null,
        req.user.id,
      ]
    );
    const payment = payRows[0];
    const receiptNumber = `RCPT-${req.schoolId}-${String(payment.id).padStart(6, '0')}`;
    const { rows: rcptRows } = await client.query(
      `INSERT INTO receipts (school_id, payment_id, student_id, receipt_number, amount_paise, notification_status)
       VALUES ($1, $2, $3, $4, $5, 'sent') RETURNING *`,
      [req.schoolId, payment.id, fee.student_id, receiptNumber, body.amountPaise]
    );
    const nextPaid = Number(fee.paid_paise) + body.amountPaise;
    const nextStatus = nextPaid >= netDue ? 'paid' : 'partial';
    await client.query(
      `UPDATE student_fees SET paid_paise = $3, status = $4, updated_at = NOW() WHERE id = $1 AND school_id = $2`,
      [fee.id, req.schoolId, nextPaid, nextStatus]
    );
    await writeAdminAudit({ req, entityType: 'payment', entityId: payment.id, action: 'collect_fee', metadata: { ...body, receiptNumber } }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { payment, receipt: rcptRows[0] } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.get('/payments', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE p.school_id = $1';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (s.full_name ILIKE $${params.length} OR COALESCE(r.receipt_number, '') ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM payments p JOIN students s ON s.id = p.student_id LEFT JOIN receipts r ON r.payment_id = p.id ${where}`, params),
    pool.query(
      `SELECT p.*, s.full_name AS student_name, s.scholar_number, r.receipt_number,
              fs.name AS fee_name, sch.name AS school_name, sch.code AS school_code
       FROM payments p
       JOIN students s ON s.id = p.student_id
       JOIN schools sch ON sch.id = p.school_id
       JOIN student_fees sf ON sf.id = p.student_fee_id
       JOIN fee_structures fs ON fs.id = sf.fee_structure_id
       LEFT JOIN receipts r ON r.payment_id = p.id
       ${where}
       ORDER BY p.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/payments/:paymentId/refund', requireAnyPermission('finance.fees.refund', 'fees.manage'), async (req, res) => {
  const paymentId = Number(req.params.paymentId);
  const { reason } = refundSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const pay = await assertInSchool('payments', paymentId, req.schoolId, 'Payment', client);
    if (pay.status !== 'captured') throw new ApiError(409, 'Only captured payments can be refunded');
    const fee = await assertInSchool('student_fees', pay.student_fee_id, req.schoolId, 'Fee invoice', client);
    const nextPaid = Math.max(0, Number(fee.paid_paise) - Number(pay.amount_paise));
    const netDue = Number(fee.base_amount_paise) - Number(fee.discount_paise) + Number(fee.late_fee_paise);
    const nextFeeStatus = nextPaid >= netDue ? 'paid' : nextPaid > 0 ? 'partial' : 'pending';

    const { rows } = await client.query(
      `UPDATE payments
       SET status = 'refunded', refunded_amount_paise = amount_paise, refund_reason = $3, refunded_at = NOW(), refunded_by = $4, updated_at = NOW()
       WHERE id = $1 AND school_id = $2 RETURNING *`,
      [paymentId, req.schoolId, reason, req.user.id]
    );
    await client.query(
      `UPDATE student_fees SET paid_paise = $3, status = $4, updated_at = NOW() WHERE id = $1 AND school_id = $2`,
      [fee.id, req.schoolId, nextPaid, nextFeeStatus]
    );
    await writeAdminAudit({ req, entityType: 'payment', entityId: paymentId, action: 'refund', metadata: { reason, amountPaise: pay.amount_paise } }, client);
    await client.query('COMMIT');
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Expenses ──
router.get('/expenses', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE school_id = $1';
  if (req.query.category) {
    params.push(String(req.query.category));
    where += ` AND category = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (title ILIKE $${params.length} OR COALESCE(vendor_name, '') ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM school_expenses ${where}`, params),
    pool.query(
      `SELECT * FROM school_expenses ${where} ORDER BY expense_date DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/expenses', async (req, res) => {
  const body = expenseSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO school_expenses
      (school_id, category, title, amount_paise, expense_date, payment_mode, vendor_name, reference_no, notes, recorded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [req.schoolId, body.category, body.title, body.amountPaise, body.expenseDate, body.paymentMode, body.vendorName ?? null, body.referenceNo ?? null, body.notes ?? null, req.user.id]
  );
  await writeAdminAudit({ req, entityType: 'expense', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/expenses/:expenseId', requireAnyPermission('finance.expenses.approve', 'fees.manage'), async (req, res) => {
  const expenseId = Number(req.params.expenseId);
  await assertInSchool('school_expenses', expenseId, req.schoolId, 'Expense');
  await pool.query('DELETE FROM school_expenses WHERE id = $1 AND school_id = $2', [expenseId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'expense', entityId: expenseId, action: 'delete' });
  res.json({ success: true, message: 'Expense deleted' });
});

// ── Payroll (Salary Slips) ──
router.get('/payroll', requireFeature('salary_slips'), async (req, res) => {
  const { page, limit, offset } = parseListQuery(req.query);
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM salary_slips WHERE school_id = $1`, [req.schoolId]),
    pool.query(
      `SELECT ss.*, COALESCE(tu.name, st.full_name) AS employee_name,
              CASE WHEN ss.teacher_id IS NOT NULL THEN 'teacher' ELSE st.staff_type END AS role_label
       FROM salary_slips ss
       LEFT JOIN teachers t ON t.id = ss.teacher_id LEFT JOIN users tu ON tu.id = t.user_id
       LEFT JOIN staff st ON st.id = ss.staff_id
       WHERE ss.school_id = $1
       ORDER BY ss.salary_year DESC, ss.salary_month DESC, ss.id DESC
       LIMIT $2 OFFSET $3`,
      [req.schoolId, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/payroll', requireFeature('salary_slips'), requireAnyPermission('finance.payroll.verify', 'fees.manage'), async (req, res) => {
  const body = salarySlipSchema.parse(req.body);
  if (Boolean(body.teacherId) === Boolean(body.staffId)) {
    throw new ApiError(400, 'Provide exactly one of teacherId or staffId');
  }
  const netPaise = body.basicPaise + body.allowancesPaise - body.deductionsPaise;
  if (netPaise < 0) throw new ApiError(400, 'Net salary cannot be negative');
  const slipNo = `SAL-${req.schoolId}-${body.salaryYear}${String(body.salaryMonth).padStart(2, '0')}-${Date.now().toString().slice(-4)}`;
  const { rows } = await pool.query(
    `INSERT INTO salary_slips
      (school_id, teacher_id, staff_id, slip_number, salary_year, salary_month, basic_paise, allowances_paise, deductions_paise, net_paise, status, generated_by, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'issued', $11, $12)
     RETURNING *`,
    [req.schoolId, body.teacherId ?? null, body.staffId ?? null, slipNo, body.salaryYear, body.salaryMonth, body.basicPaise, body.allowancesPaise, body.deductionsPaise, netPaise, req.user.id, body.notes ?? null]
  );
  await writeAdminAudit({ req, entityType: 'salary_slip', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/payroll/:slipId/pay', requireFeature('salary_slips'), requireAnyPermission('finance.payroll.verify', 'fees.manage'), async (req, res) => {
  const slipId = Number(req.params.slipId);
  await assertInSchool('salary_slips', slipId, req.schoolId, 'Salary slip');
  const body = z.object({
    paymentMode: z.enum(['bank_transfer', 'upi', 'cheque', 'cash']).default('bank_transfer'),
    paymentReference: z.string().trim().min(2).max(100),
  }).parse(req.body);
  const { rows } = await pool.query(
    `UPDATE salary_slips
     SET status = 'paid', payment_mode = $3, payment_reference = $4, paid_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [slipId, req.schoolId, body.paymentMode, body.paymentReference]
  );
  await writeAdminAudit({ req, entityType: 'salary_slip', entityId: slipId, action: 'mark_paid', metadata: body });
  res.json({ success: true, data: rows[0] });
});

// ── Daybook Summary ──
router.get('/daybook', async (req, res) => {
  const from = req.query.from || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  const [{ rows: inflows }, { rows: expRows }, { rows: salRows }] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(amount_paise), 0)::bigint AS total_paise, COUNT(*)::int AS count
       FROM payments WHERE school_id = $1 AND status = 'captured' AND paid_at::date BETWEEN $2 AND $3`,
      [req.schoolId, from, to]
    ),
    pool.query(
      `SELECT COALESCE(SUM(amount_paise), 0)::bigint AS total_paise, COUNT(*)::int AS count
       FROM school_expenses WHERE school_id = $1 AND expense_date BETWEEN $2 AND $3`,
      [req.schoolId, from, to]
    ),
    pool.query(
      `SELECT COALESCE(SUM(net_paise), 0)::bigint AS total_paise, COUNT(*)::int AS count
       FROM salary_slips WHERE school_id = $1 AND status = 'paid' AND paid_at::date BETWEEN $2 AND $3`,
      [req.schoolId, from, to]
    ),
  ]);
  const feeInflow = Number(inflows[0].total_paise);
  const expenseOut = Number(expRows[0].total_paise);
  const payrollOut = Number(salRows[0].total_paise);
  res.json({
    success: true,
    data: {
      from,
      to,
      feeInflowPaise: feeInflow,
      expenseOutflowPaise: expenseOut,
      payrollOutflowPaise: payrollOut,
      netBalancePaise: feeInflow - expenseOut - payrollOut,
      counts: { fees: inflows[0].count, expenses: expRows[0].count, payroll: salRows[0].count },
    },
  });
});

export default router;
