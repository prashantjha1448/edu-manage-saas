import crypto from 'crypto';
import { ApiError } from '../../utils/ApiError.js';
import {
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
} from '../students/students.repository.js';
import { assertCanAccessStudent } from '../students/students.service.js';
import {
  assignFeeToEnrollmentsTx,
  captureRazorpayPaymentTx,
  createFeeStructure,
  createPendingRazorpayPayment,
  findFeeStructuresBySchool,
  findPaymentByIdempotencyKey,
  findStudentFeeById,
  findStudentFeeLedger,
  recordCashPaymentTx,
  updateReceiptNotificationStatus,
} from './fees.repository.js';

const createRazorpayGatewayOrder = async ({ amountPaise, currency, receipt }) => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new ApiError(500, 'Razorpay credentials are not configured');
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency,
      receipt,
    }),
  });

  if (!res.ok) {
    throw new ApiError(502, 'Failed to create payment order with Razorpay');
  }
  return res.json();
};

const defaultReceiptNotifier = async ({ receipt }) => {
  // Placeholder hook for WhatsApp API integration in Phase 7/8
  if (!receipt.parent_phone) return 'skipped';
  return 'sent';
};

const defaultDeps = {
  createFeeStructure,
  findFeeStructuresBySchool,
  assignFeeToEnrollmentsTx,
  findStudentFeeLedger,
  findStudentFeeById,
  findPaymentByIdempotencyKey,
  createPendingRazorpayPayment,
  captureRazorpayPaymentTx,
  recordCashPaymentTx,
  updateReceiptNotificationStatus,
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
  createRazorpayGatewayOrder,
  dispatchReceiptNotification: defaultReceiptNotifier,
};

export const computeRemainingPaise = (fee) => {
  const totalPayable =
    Number(fee.base_amount_paise) - Number(fee.discount_paise) + Number(fee.late_fee_paise);
  return Math.max(0, totalPayable - Number(fee.paid_paise));
};

export const verifyRazorpayCheckoutSignature = ({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  secret = process.env.RAZORPAY_KEY_SECRET,
}) => {
  if (!secret || !razorpaySignature) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(razorpaySignature, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

export const verifyRazorpayWebhookSignature = ({
  rawBody,
  signature,
  webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET,
}) => {
  if (!webhookSecret || !signature || !rawBody) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(signature, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

const notifyReceiptSafely = async (captureResult, deps) => {
  if (captureResult.alreadyCaptured || !captureResult.receipt) return;
  try {
    const status = await deps.dispatchReceiptNotification({ receipt: captureResult.receipt });
    await deps.updateReceiptNotificationStatus(captureResult.receipt.id, status);
    captureResult.receipt.notification_status = status;
  } catch {
    await deps.updateReceiptNotificationStatus(captureResult.receipt.id, 'failed').catch(() => {});
  }
};

export const addFeeStructure = async (params, deps = defaultDeps) =>
  deps.createFeeStructure({ ...params, name: params.name.trim() });

export const listFeeStructures = async (schoolId, deps = defaultDeps) =>
  deps.findFeeStructuresBySchool(schoolId);

export const assignFees = async (params, deps = defaultDeps) =>
  deps.assignFeeToEnrollmentsTx({
    ...params,
    periodLabel: params.periodLabel.trim().toUpperCase(),
  });

export const getStudentFees = async (
  { schoolId, studentId, actorUserId, actorRoles },
  deps = defaultDeps
) => {
  const student = await deps.findStudentWithActiveEnrollment(studentId, schoolId);
  if (!student) {
    throw new ApiError(404, 'Student not found in this school');
  }

  const isSelf = student.user_id !== null && student.user_id === actorUserId;
  if (!isSelf) {
    await assertCanAccessStudent(
      { userId: actorUserId, schoolRoles: actorRoles, studentId },
      { isUserParentOfStudent: deps.isUserParentOfStudent }
    );
  }

  const invoices = await deps.findStudentFeeLedger({ schoolId, studentId });
  const totalDuePaise = invoices.reduce((acc, inv) => acc + computeRemainingPaise(inv), 0);

  return {
    studentId,
    scholarNumber: student.scholar_number,
    fullName: student.full_name,
    totalDuePaise,
    invoices,
  };
};

export const initiateRazorpayOrder = async (
  {
    schoolId,
    studentFeeId,
    amountPaise,
    paymentMode = 'razorpay',
    idempotencyKey,
    actorUserId,
    actorRoles,
  },
  deps = defaultDeps
) => {
  const existing = await deps.findPaymentByIdempotencyKey({ schoolId, idempotencyKey });
  if (existing) {
    return { idempotentReplay: true, payment: existing };
  }

  const fee = await deps.findStudentFeeById({ schoolId, studentFeeId });
  if (!fee) {
    throw new ApiError(404, 'Student fee invoice not found');
  }
  if (['paid', 'waived', 'cancelled'].includes(fee.status)) {
    throw new ApiError(409, `Fee invoice is already ${fee.status}`);
  }

  const student = await deps.findStudentWithActiveEnrollment(fee.student_id, schoolId);
  const isSelf = student && student.user_id === actorUserId;
  if (!isSelf) {
    await assertCanAccessStudent(
      { userId: actorUserId, schoolRoles: actorRoles, studentId: fee.student_id },
      { isUserParentOfStudent: deps.isUserParentOfStudent }
    );
  }

  const remaining = computeRemainingPaise(fee);
  const payAmount = amountPaise ?? remaining;
  if (payAmount <= 0 || payAmount > remaining) {
    throw new ApiError(400, `Payment amount must be between 1 and ${remaining} paise`);
  }

  const order = await deps.createRazorpayGatewayOrder({
    amountPaise: payAmount,
    currency: 'INR',
    receipt: `sf_${fee.id}_${Date.now()}`,
  });

  const payment = await deps.createPendingRazorpayPayment({
    schoolId,
    studentId: fee.student_id,
    studentFeeId: fee.id,
    amountPaise: payAmount,
    paymentMode,
    idempotencyKey,
    razorpayOrderId: order.id,
    collectedBy: actorUserId,
  });

  return {
    idempotentReplay: false,
    payment,
    razorpayOrder: order,
  };
};

export const verifyRazorpayCheckout = async (
  {
    schoolId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    paymentMode,
    actorUserId,
    ipAddress,
  },
  deps = defaultDeps
) => {
  const valid = verifyRazorpayCheckoutSignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });
  if (!valid) {
    throw new ApiError(400, 'Invalid Razorpay payment signature');
  }

  const result = await deps.captureRazorpayPaymentTx({
    expectedSchoolId: schoolId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    paymentMode: paymentMode || null,
    actorUserId,
    ipAddress,
  });

  await notifyReceiptSafely(result, deps);
  return result;
};

export const processRazorpayWebhook = async (
  { rawBody, signature, payload, ipAddress },
  deps = defaultDeps
) => {
  const valid = verifyRazorpayWebhookSignature({ rawBody, signature });
  if (!valid) {
    throw new ApiError(401, 'Invalid Razorpay webhook signature');
  }

  if (payload?.event !== 'payment.captured') {
    return { ignored: true, event: payload?.event || 'unknown' };
  }

  const entity = payload?.payload?.payment?.entity;
  if (!entity?.order_id || !entity?.id) {
    throw new ApiError(400, 'Malformed Razorpay payment.captured payload');
  }

  const allowedModes = ['upi', 'card', 'netbanking', 'emi'];
  const paymentMode = allowedModes.includes(entity.method) ? entity.method : 'razorpay';

  const result = await deps.captureRazorpayPaymentTx({
    razorpayOrderId: entity.order_id,
    razorpayPaymentId: entity.id,
    paymentMode,
    ipAddress,
  });

  await notifyReceiptSafely(result, deps);
  return { ignored: false, ...result };
};

export const collectCashFeePayment = async (
  { schoolId, studentFeeId, amountPaise, idempotencyKey, collectedBy, ipAddress },
  deps = defaultDeps
) => {
  const fee = await deps.findStudentFeeById({ schoolId, studentFeeId });
  if (!fee) {
    throw new ApiError(404, 'Student fee invoice not found');
  }

  const remaining = computeRemainingPaise(fee);
  const payAmount = amountPaise ?? remaining;
  if (payAmount <= 0 || payAmount > remaining) {
    throw new ApiError(400, `Cash amount must be between 1 and ${remaining} paise`);
  }

  const result = await deps.recordCashPaymentTx({
    schoolId,
    studentFeeId,
    amountPaise: payAmount,
    idempotencyKey,
    collectedBy,
    ipAddress,
  });

  await notifyReceiptSafely(result, deps);
  return result;
};
