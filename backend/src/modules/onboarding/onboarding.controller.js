import {
  onboardingParamSchema,
  rejectApplicationSchema,
  resubmitApplicationSchema,
  schoolParamSchema,
  submitApplicationSchema,
  verifyDocsSchema,
  verifyOtpSchema,
} from './onboarding.schema.js';
import {
  approveOnboardingApplication,
  rejectOnboardingApplication,
  resubmitOnboardingApplication,
  submitOnboardingApplication,
  verifyOnboardingDocs,
  verifyOnboardingOtp,
} from './onboarding.service.js';

export const submit = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = submitApplicationSchema.parse(req.body);

  const data = await submitOnboardingApplication({
    schoolId,
    ...body,
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: 'Application submitted in pending state. Verify OTP and documents before approval.',
    data,
  });
};

export const verifyOtp = async (req, res) => {
  const { schoolId, applicationId } = onboardingParamSchema.parse(req.params);
  const { otp } = verifyOtpSchema.parse(req.body);

  const data = await verifyOnboardingOtp({
    schoolId,
    applicationId,
    otp,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Application OTP verified',
    data,
  });
};

export const verifyDocs = async (req, res) => {
  const { schoolId, applicationId } = onboardingParamSchema.parse(req.params);
  const { docsVerified } = verifyDocsSchema.parse(req.body);

  const data = await verifyOnboardingDocs({
    schoolId,
    applicationId,
    docsVerified,
    reviewerUserId: req.user.id,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Document verification status updated',
    data,
  });
};

export const approve = async (req, res) => {
  const { schoolId, applicationId } = onboardingParamSchema.parse(req.params);

  const data = await approveOnboardingApplication({
    schoolId,
    applicationId,
    reviewerUserId: req.user.id,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: data.alreadyApproved
      ? 'Application was already approved'
      : 'Application approved and account provisioned',
    data,
  });
};

export const reject = async (req, res) => {
  const { schoolId, applicationId } = onboardingParamSchema.parse(req.params);
  const { rejectionReason } = rejectApplicationSchema.parse(req.body);

  const data = await rejectOnboardingApplication({
    schoolId,
    applicationId,
    reviewerUserId: req.user.id,
    rejectionReason,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Application rejected',
    data,
  });
};

export const resubmit = async (req, res) => {
  const { schoolId, applicationId } = onboardingParamSchema.parse(req.params);
  const { payload } = resubmitApplicationSchema.parse(req.body);

  const data = await resubmitOnboardingApplication({
    schoolId,
    applicationId,
    payload,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Application resubmitted for review',
    data,
  });
};
