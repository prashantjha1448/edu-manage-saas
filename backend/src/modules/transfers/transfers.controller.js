import {
  consentTransferSchema,
  importTransferSchema,
  initiateTransferSchema,
  transferParamSchema,
} from './transfers.schema.js';
import {
  getTransferDetails,
  importConsentedTransfer,
  initiateTransfer,
  verifyAndGrantTransferConsent,
} from './transfers.service.js';

export const initiate = async (req, res) => {
  const body = initiateTransferSchema.parse(req.body);

  const data = await initiateTransfer({
    targetSchoolId: req.schoolId,
    ...body,
    initiatedBy: req.user.id,
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: 'Transfer request initiated. Awaiting OTP consent.',
    data,
  });
};

export const consent = async (req, res) => {
  const { schoolId, transferId } = transferParamSchema.parse(req.params);
  const body = consentTransferSchema.parse(req.body);

  const data = await verifyAndGrantTransferConsent({
    transferId,
    targetSchoolId: schoolId,
    ...body,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Transfer consent verified and recorded',
    data,
  });
};

export const getOne = async (req, res) => {
  const { schoolId, transferId } = transferParamSchema.parse(req.params);

  const data = await getTransferDetails({
    transferId,
    targetSchoolId: schoolId,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, data });
};

export const importToApplication = async (req, res) => {
  const { schoolId, transferId } = transferParamSchema.parse(req.params);
  const body = importTransferSchema.parse(req.body);

  const data = await importConsentedTransfer({
    transferId,
    targetSchoolId: schoolId,
    actorUserId: req.user.id,
    ...body,
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: 'Verified profile imported into School B admission application',
    data,
  });
};
