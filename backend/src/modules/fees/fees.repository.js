import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';

export const createFeeStructure = async ({
  schoolId,
  academicYearId,
  classId,
  name,
  amountPaise,
  frequency,
  dueDay = null,
}) => {
  const yearRes = await pool.query(
    `SELECT id FROM academic_years WHERE id = $1 AND school_id = $2`,
    [academicYearId, schoolId]
  );
  if (!yearRes.rows[0]) {
    throw new ApiError(400, 'Academic year does not belong to this school');
  }

  const classRes = await pool.query(
    `SELECT id FROM classes WHERE id = $1 AND school_id = $2`,
    [classId, schoolId]
  );
  if (!classRes.rows[0]) {
    throw new ApiError(400, 'Class does not belong to this school');
  }

  const { rows } = await pool.query(
    `INSERT INTO fee_structures (
       school_id, academic_year_id, class_id, name, amount_paise, frequency, due_day
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, school_id, academic_year_id, class_id, name, amount_paise, frequency, due_day, is_active, created_at`,
    [schoolId, academicYearId, classId, name, amountPaise, frequency, dueDay]
  );
  return rows[0];
};

export const findFeeStructuresBySchool = async (schoolId) => {
  const { rows } = await pool.query(
    `SELECT fs.*, c.name AS class_name, ay.name AS academic_year_name
     FROM fee_structures fs
     JOIN classes c ON c.id = fs.class_id
     JOIN academic_years ay ON ay.id = fs.academic_year_id
     WHERE fs.school_id = $1 AND fs.is_active = TRUE
     ORDER BY ay.start_date DESC, c.display_order ASC, fs.name ASC`,
    [schoolId]
  );
  return rows;
};

export const assignFeeToEnrollmentsTx = async ({
  schoolId,
  feeStructureId,
  periodLabel,
  dueDate,
  discountPaise = 0,
  studentIds = null,
  actorUserId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const fsRes = await client.query(
      `SELECT id, academic_year_id, class_id, amount_paise, is_active
       FROM fee_structures
       WHERE id = $1 AND school_id = $2`,
      [feeStructureId, schoolId]
    );
    const fs = fsRes.rows[0];
    if (!fs || !fs.is_active) {
      throw new ApiError(404, 'Active fee structure not found in this school');
    }
    if (discountPaise > Number(fs.amount_paise)) {
      throw new ApiError(400, 'Discount cannot exceed fee amount');
    }

    const enrollRes = await client.query(
      `SELECT e.id AS enrollment_id, e.student_id
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
       WHERE e.school_id = $1
         AND e.academic_year_id = $2
         AND e.class_id = $3
         AND e.status = 'active'
         AND s.status = 'active'
         AND ($4::int[] IS NULL OR e.student_id = ANY($4::int[]))`,
      [schoolId, fs.academic_year_id, fs.class_id, studentIds]
    );

    if (enrollRes.rows.length === 0) {
      throw new ApiError(404, 'No active enrolled students matched for fee assignment');
    }

    const assigned = [];
    for (const row of enrollRes.rows) {
      const insertRes = await client.query(
        `INSERT INTO student_fees (
           school_id, student_id, enrollment_id, fee_structure_id, period_label,
           base_amount_paise, discount_paise, due_date, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
         ON CONFLICT (enrollment_id, fee_structure_id, period_label) DO NOTHING
         RETURNING id, student_id, enrollment_id, period_label, base_amount_paise, discount_paise, due_date, status`,
        [
          schoolId,
          row.student_id,
          row.enrollment_id,
          feeStructureId,
          periodLabel,
          fs.amount_paise,
          discountPaise,
          dueDate,
        ]
      );
      if (insertRes.rows[0]) {
        assigned.push(insertRes.rows[0]);
      }
    }

    await recordAuditLog(
      {
        schoolId,
        actorUserId,
        entityType: 'fee_structure',
        entityId: feeStructureId,
        action: 'fees.assigned',
        metadata: { periodLabel, newlyAssignedCount: assigned.length },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      matchedStudents: enrollRes.rows.length,
      newlyAssignedCount: assigned.length,
      assigned,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findStudentFeeLedger = async ({ schoolId, studentId }) => {
  const { rows } = await pool.query(
    `SELECT sf.*, fs.name AS fee_name, fs.frequency
     FROM student_fees sf
     JOIN fee_structures fs ON fs.id = sf.fee_structure_id
     WHERE sf.school_id = $1 AND sf.student_id = $2
     ORDER BY sf.due_date DESC, sf.id DESC`,
    [schoolId, studentId]
  );
  return rows;
};

export const findStudentFeeById = async ({ schoolId, studentFeeId }) => {
  const { rows } = await pool.query(
    `SELECT * FROM student_fees WHERE id = $1 AND school_id = $2`,
    [studentFeeId, schoolId]
  );
  return rows[0] || null;
};

export const findPaymentByIdempotencyKey = async ({ schoolId, idempotencyKey }) => {
  const { rows } = await pool.query(
    `SELECT p.*, r.id AS receipt_id, r.receipt_number, r.parent_phone, r.notification_status
     FROM payments p
     LEFT JOIN receipts r ON r.payment_id = p.id
     WHERE p.school_id = $1 AND p.idempotency_key = $2`,
    [schoolId, idempotencyKey]
  );
  return rows[0] || null;
};

export const createPendingRazorpayPayment = async ({
  schoolId,
  studentId,
  studentFeeId,
  amountPaise,
  paymentMode,
  idempotencyKey,
  razorpayOrderId,
  collectedBy,
}) => {
  const { rows } = await pool.query(
    `INSERT INTO payments (
       school_id, student_id, student_fee_id, amount_paise, payment_mode,
       provider, idempotency_key, razorpay_order_id, status, collected_by
     )
     VALUES ($1, $2, $3, $4, $5, 'razorpay', $6, $7, 'created', $8)
     RETURNING *`,
    [
      schoolId,
      studentId,
      studentFeeId,
      amountPaise,
      paymentMode,
      idempotencyKey,
      razorpayOrderId,
      collectedBy,
    ]
  );
  return rows[0];
};

const issueReceiptTx = async (client, { schoolId, paymentId, studentId, amountPaise }) => {
  const schoolRes = await client.query(
    `SELECT code FROM schools WHERE id = $1 FOR UPDATE`,
    [schoolId]
  );
  const school = schoolRes.rows[0];
  if (!school) {
    throw new ApiError(404, 'School not found');
  }

  const countRes = await client.query(
    `SELECT COUNT(*)::int AS total FROM receipts WHERE school_id = $1`,
    [schoolId]
  );
  const nextNumber = countRes.rows[0].total + 1;
  const year = new Date().getFullYear();
  const receiptNumber = `${school.code.toUpperCase()}-RCP-${year}-${String(nextNumber).padStart(5, '0')}`;

  const parentRes = await client.query(
    `SELECT u.phone
     FROM parent_student_relationships psr
     JOIN parents p ON p.id = psr.parent_id
     JOIN users u ON u.id = p.user_id
     WHERE psr.student_id = $1 AND u.phone IS NOT NULL
     ORDER BY psr.is_primary_contact DESC, psr.id ASC
     LIMIT 1`,
    [studentId]
  );
  const parentPhone = parentRes.rows[0]?.phone || null;

  const { rows } = await client.query(
    `INSERT INTO receipts (
       school_id, payment_id, student_id, receipt_number, amount_paise, parent_phone, notification_status
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'pending')
     RETURNING *`,
    [schoolId, paymentId, studentId, receiptNumber, amountPaise, parentPhone]
  );
  return rows[0];
};

const applyPaymentToFeeTx = async (client, { studentFeeId, schoolId, payAmountPaise }) => {
  const feeRes = await client.query(
    `SELECT id, base_amount_paise, discount_paise, late_fee_paise, paid_paise, status
     FROM student_fees
     WHERE id = $1 AND school_id = $2
     FOR UPDATE`,
    [studentFeeId, schoolId]
  );
  const fee = feeRes.rows[0];
  if (!fee) {
    throw new ApiError(404, 'Student fee invoice not found');
  }
  if (['waived', 'cancelled'].includes(fee.status)) {
    throw new ApiError(409, `Cannot pay a ${fee.status} fee invoice`);
  }

  const totalPayable =
    Number(fee.base_amount_paise) - Number(fee.discount_paise) + Number(fee.late_fee_paise);
  const newPaid = Number(fee.paid_paise) + Number(payAmountPaise);
  if (newPaid > totalPayable) {
    throw new ApiError(409, 'Payment amount exceeds remaining fee balance');
  }

  const nextStatus = newPaid === totalPayable ? 'paid' : 'partial';
  const { rows } = await client.query(
    `UPDATE student_fees
     SET paid_paise = $2,
         status = $3,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [studentFeeId, newPaid, nextStatus]
  );
  return rows[0];
};

export const captureRazorpayPaymentTx = async ({
  expectedSchoolId = null,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  paymentMode = null,
  actorUserId = null,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const payRes = await client.query(
      `SELECT * FROM payments WHERE razorpay_order_id = $1 FOR UPDATE`,
      [razorpayOrderId]
    );
    const payment = payRes.rows[0];
    if (!payment || (expectedSchoolId !== null && payment.school_id !== expectedSchoolId)) {
      throw new ApiError(404, 'Payment order not found');
    }

    // Idempotent return if webhook & client callback both arrive
    if (payment.status === 'captured') {
      const rcpRes = await client.query(`SELECT * FROM receipts WHERE payment_id = $1`, [payment.id]);
      const feeRes = await client.query(`SELECT * FROM student_fees WHERE id = $1`, [payment.student_fee_id]);
      await client.query('COMMIT');
      return {
        alreadyCaptured: true,
        payment,
        receipt: rcpRes.rows[0] || null,
        studentFee: feeRes.rows[0],
      };
    }

    const updatedFee = await applyPaymentToFeeTx(client, {
      studentFeeId: payment.student_fee_id,
      schoolId: payment.school_id,
      payAmountPaise: payment.amount_paise,
    });

    const updatedPayRes = await client.query(
      `UPDATE payments
       SET status = 'captured',
           razorpay_payment_id = $2,
           razorpay_signature = COALESCE($3, razorpay_signature),
           payment_mode = COALESCE($4, payment_mode),
           paid_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [payment.id, razorpayPaymentId, razorpaySignature, paymentMode]
    );
    const capturedPayment = updatedPayRes.rows[0];

    const receipt = await issueReceiptTx(client, {
      schoolId: payment.school_id,
      paymentId: capturedPayment.id,
      studentId: payment.student_id,
      amountPaise: Number(payment.amount_paise),
    });

    await recordAuditLog(
      {
        schoolId: payment.school_id,
        actorUserId: actorUserId || payment.collected_by,
        entityType: 'payment',
        entityId: capturedPayment.id,
        action: 'fee.payment_captured',
        metadata: {
          razorpayOrderId,
          razorpayPaymentId,
          amountPaise: Number(payment.amount_paise),
          receiptNumber: receipt.receipt_number,
        },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      alreadyCaptured: false,
      payment: capturedPayment,
      receipt,
      studentFee: updatedFee,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const recordCashPaymentTx = async ({
  schoolId,
  studentFeeId,
  amountPaise,
  idempotencyKey,
  collectedBy,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query(
      `SELECT p.*, r.receipt_number, r.parent_phone, r.notification_status
       FROM payments p
       LEFT JOIN receipts r ON r.payment_id = p.id
       WHERE p.school_id = $1 AND p.idempotency_key = $2
       FOR UPDATE OF p`,
      [schoolId, idempotencyKey]
    );
    if (existing.rows[0]) {
      await client.query('COMMIT');
      return { alreadyCaptured: true, payment: existing.rows[0] };
    }

    const feeRes = await client.query(
      `SELECT student_id FROM student_fees WHERE id = $1 AND school_id = $2`,
      [studentFeeId, schoolId]
    );
    if (!feeRes.rows[0]) {
      throw new ApiError(404, 'Student fee invoice not found in this school');
    }
    const studentId = feeRes.rows[0].student_id;

    const updatedFee = await applyPaymentToFeeTx(client, {
      studentFeeId,
      schoolId,
      payAmountPaise: amountPaise,
    });

    const payRes = await client.query(
      `INSERT INTO payments (
         school_id, student_id, student_fee_id, amount_paise, payment_mode,
         provider, idempotency_key, status, collected_by, paid_at
       )
       VALUES ($1, $2, $3, $4, 'cash', 'offline', $5, 'captured', $6, NOW())
       RETURNING *`,
      [schoolId, studentId, studentFeeId, amountPaise, idempotencyKey, collectedBy]
    );
    const payment = payRes.rows[0];

    const receipt = await issueReceiptTx(client, {
      schoolId,
      paymentId: payment.id,
      studentId,
      amountPaise,
    });

    await recordAuditLog(
      {
        schoolId,
        actorUserId: collectedBy,
        entityType: 'payment',
        entityId: payment.id,
        action: 'fee.cash_payment_recorded',
        metadata: { amountPaise, receiptNumber: receipt.receipt_number },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      alreadyCaptured: false,
      payment,
      receipt,
      studentFee: updatedFee,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const updateReceiptNotificationStatus = async (receiptId, status) => {
  await pool.query(
    `UPDATE receipts SET notification_status = $2 WHERE id = $1`,
    [receiptId, status]
  );
};
