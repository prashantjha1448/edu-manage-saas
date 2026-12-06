import { ApiError } from '../../utils/ApiError.js';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import { issueOtp, verifyOtpBeforeConsume } from '../otp/otp.service.js';
import {
  approveApplicationTx,
  createApplicationTx,
  findApplicationById,
  markApplicationDocsVerifiedTx,
  markApplicationOtpVerifiedTx,
  rejectApplicationTx,
  resubmitApplicationTx,
  schoolExists,
} from './onboarding.repository.js';

const defaultDeps = {
  schoolExists,
  createApplicationTx,
  findApplicationById,
  markApplicationOtpVerifiedTx,
  markApplicationDocsVerifiedTx,
  approveApplicationTx,
  rejectApplicationTx,
  resubmitApplicationTx,
  issueOtp,
  verifyOtpBeforeConsume,
};

const resolveContactIdentifier = (appRow) =>
  appRow.contact_phone || appRow.contact_email || null;

export const submitOnboardingApplication = async (
  { schoolId, applicantType, applicantName, contactPhone, contactEmail, payload, ipAddress },
  deps = defaultDeps
) => {
  const exists = await deps.schoolExists(schoolId);
  if (!exists) {
    throw new ApiError(404, 'School not found');
  }

  const normalizedPhone = contactPhone ? normalizePhone(contactPhone) : null;
  const normalizedEmail = contactEmail ? normalizeEmail(contactEmail) : null;
  if (!normalizedPhone && !normalizedEmail) {
    throw new ApiError(400, 'At least contactPhone or contactEmail is required');
  }

  const cleanPayload = { ...(payload || {}) };
  if (cleanPayload.parentPhone) {
    cleanPayload.parentPhone = normalizePhone(cleanPayload.parentPhone);
  }
  if (cleanPayload.parentEmail) {
    cleanPayload.parentEmail = normalizeEmail(cleanPayload.parentEmail);
  }

  const application = await deps.createApplicationTx({
    schoolId,
    applicantType,
    applicantName: applicantName.trim(),
    contactPhone: normalizedPhone,
    contactEmail: normalizedEmail,
    payload: cleanPayload,
    ipAddress,
  });

  const otpTarget = normalizedPhone || normalizedEmail;
  const otpMeta = await deps.issueOtp({
    identifier: otpTarget,
    purpose: 'onboarding',
    recipientName: applicantName.trim(),
    deliveryEmail: normalizedEmail,
  });

  return {
    application,
    otpChannel: normalizedPhone ? 'phone' : 'email',
    ...otpMeta,
  };
};

export const verifyOnboardingOtp = async (
  { schoolId, applicationId, otp, ipAddress },
  deps = defaultDeps
) => {
  const appRow = await deps.findApplicationById(applicationId, schoolId);
  if (!appRow) {
    throw new ApiError(404, 'Application not found');
  }

  const identifier = resolveContactIdentifier(appRow);
  if (!identifier) {
    throw new ApiError(400, 'Application has no contact identifier');
  }

  const otpId = await deps.verifyOtpBeforeConsume({
    identifier,
    purpose: 'onboarding',
    otp,
  });

  return deps.markApplicationOtpVerifiedTx({
    applicationId,
    schoolId,
    otpId,
    ipAddress,
  });
};

export const verifyOnboardingDocs = async (
  { schoolId, applicationId, docsVerified, reviewerUserId, ipAddress },
  deps = defaultDeps
) => {
  return deps.markApplicationDocsVerifiedTx({
    applicationId,
    schoolId,
    docsVerified,
    reviewerUserId,
    ipAddress,
  });
};

export const approveOnboardingApplication = async (
  { schoolId, applicationId, reviewerUserId, ipAddress },
  deps = defaultDeps
) => {
  return deps.approveApplicationTx({
    applicationId,
    schoolId,
    reviewerUserId,
    ipAddress,
  });
};

export const rejectOnboardingApplication = async (
  { schoolId, applicationId, reviewerUserId, rejectionReason, ipAddress },
  deps = defaultDeps
) => {
  return deps.rejectApplicationTx({
    applicationId,
    schoolId,
    reviewerUserId,
    rejectionReason: rejectionReason.trim(),
    ipAddress,
  });
};

export const resubmitOnboardingApplication = async (
  { schoolId, applicationId, payload, ipAddress },
  deps = defaultDeps
) => {
  return deps.resubmitApplicationTx({
    applicationId,
    schoolId,
    payload,
    ipAddress,
  });
};
