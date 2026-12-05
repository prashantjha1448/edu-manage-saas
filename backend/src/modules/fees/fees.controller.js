import {
  assignFeesSchema,
  cashPaymentSchema,
  createFeeStructureSchema,
  createRazorpayOrderSchema,
  schoolParamSchema,
  studentFeeParamSchema,
  verifyRazorpaySchema,
} from './fees.schema.js';
import {
  addFeeStructure,
  assignFees,
  collectCashFeePayment,
  getStudentFees,
  initiateRazorpayOrder,
  listFeeStructures,
  processRazorpayWebhook,
  verifyRazorpayCheckout,
} from './fees.service.js';

export const createStructure = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createFeeStructureSchema.parse(req.body);
  const data = await addFeeStructure({ schoolId, ...body });
  res.status(201).json({ success: true, data });
};

export const getStructures = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await listFeeStructures(schoolId);
  res.status(200).json({ success: true, data });
};

export const assignFeeToStudents = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = assignFeesSchema.parse(req.body);
  const data = await assignFees({
    schoolId,
    ...body,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const getStudentLedger = async (req, res) => {
  const { schoolId, studentId } = studentFeeParamSchema.parse(req.params);
  const data = await getStudentFees({
    schoolId,
    studentId,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};

export const createRazorpayOrder = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const headerKey = req.headers['idempotency-key'];
  const body = createRazorpayOrderSchema.parse({
    ...req.body,
    ...(typeof headerKey === 'string' && !req.body?.idempotencyKey
      ? { idempotencyKey: headerKey }
      : {}),
  });

  const data = await initiateRazorpayOrder({
    schoolId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(data.idempotentReplay ? 200 : 201).json({ success: true, data });
};

export const verifyRazorpayPayment = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = verifyRazorpaySchema.parse(req.body);

  const data = await verifyRazorpayCheckout({
    schoolId,
    ...body,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const recordCashPayment = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const headerKey = req.headers['idempotency-key'];
  const body = cashPaymentSchema.parse({
    ...req.body,
    ...(typeof headerKey === 'string' && !req.body?.idempotencyKey
      ? { idempotencyKey: headerKey }
      : {}),
  });

  const data = await collectCashFeePayment({
    schoolId,
    ...body,
    collectedBy: req.user.id,
    ipAddress: req.ip,
  });
  res.status(data.alreadyCaptured ? 200 : 201).json({ success: true, data });
};

export const handleRazorpayWebhook = async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const data = await processRazorpayWebhook({
    rawBody: req.rawBody,
    signature: typeof signature === 'string' ? signature : '',
    payload: req.body,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};
