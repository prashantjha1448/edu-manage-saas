import { ApiError } from '../../utils/ApiError.js';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import { findUserRolesInSchool } from '../auth/auth.repository.js';
import { recordAuditLog } from '../audit/audit.repository.js';
import { issueOtp, verifyOtpBeforeConsume } from '../otp/otp.service.js';
import {
  createTransferRequest,
  findAuthorizedConsentContact,
  findTransferableStudentByCode,
  findTransferById,
  grantTransferConsentTx,
  importConsentedTransferTx,
  isAuthorizedTransferSigner,
} from './transfers.repository.js';

const defaultDeps = {
  findTransferableStudentByCode,
  findAuthorizedConsentContact,
  isAuthorizedTransferSigner,
  findUserRolesInSchool,
  createTransferRequest,
  findTransferById,
  grantTransferConsentTx,
  importConsentedTransferTx,
  issueOtp,
  verifyOtpBeforeConsume,
  recordAuditLog,
};

// Strict privacy allowlist: never include attendance, fees, marks, or internal remarks.
export const buildTransferableSnapshot = (studentRecord) => ({
  fullName: studentRecord.full_name,
  dob: studentRecord.dob,
  gender: studentRecord.gender,
  previousSchoolName: studentRecord.school_name,
  previousSchoolCode: studentRecord.school_code,
  lastClassName: studentRecord.last_class_name || null,
  academicYearName: studentRecord.academic_year_name || null,
});

export const initiateTransfer = async (
  { targetSchoolId, sourceSchoolCode, scholarNumber, dob, initiatedBy, ipAddress },
  deps = defaultDeps
) => {
  const student = await deps.findTransferableStudentByCode({
    sourceSchoolCode,
    scholarNumber,
    dob,
  });

  if (!student) {
    throw new ApiError(404, 'No matching transferable student found');
  }
  if (student.school_id === targetSchoolId) {
    throw new ApiError(400, 'Source and target school cannot be the same');
  }

  const contact = await deps.findAuthorizedConsentContact(student.id);
  if (!contact || !contact.contact_identifier) {
    throw new ApiError(400, 'No verified parent or student contact available for OTP consent');
  }

  const transfer = await deps.createTransferRequest({
    sourceSchoolId: student.school_id,
    sourceStudentId: student.id,
    targetSchoolId,
    initiatedBy,
    ipAddress,
  });

  const otpResult = await deps.issueOtp({
    identifier: contact.contact_identifier,
    purpose: 'transfer_consent',
  });

  return {
    transferId: transfer.id,
    status: transfer.status,
    consentChannel: contact.phone ? 'phone' : 'email',
    ...otpResult,
  };
};

export const verifyAndGrantTransferConsent = async (
  { transferId, targetSchoolId, otp, consentAccepted, actorUserId, ipAddress },
  deps = defaultDeps
) => {
  if (!consentAccepted) {
    throw new ApiError(400, 'Explicit consent is required to share student profile');
  }

  const transfer = await deps.findTransferById(transferId);
  if (!transfer || transfer.target_school_id !== targetSchoolId) {
    throw new ApiError(404, 'Transfer request not found');
  }
  if (transfer.status !== 'requested') {
    throw new ApiError(409, `Transfer request is already ${transfer.status}`);
  }

  const targetRoles = await deps.findUserRolesInSchool(actorUserId, targetSchoolId);
  const isTargetAdmin = targetRoles.includes('admin');
  const isSigner = await deps.isAuthorizedTransferSigner(actorUserId, transfer.source_student_id);
  if (!isTargetAdmin && !isSigner) {
    throw new ApiError(403, 'Not authorized to submit transfer consent');
  }

  const contact = await deps.findAuthorizedConsentContact(transfer.source_student_id);
  if (!contact || !contact.contact_identifier) {
    throw new ApiError(400, 'Authorized consent contact not found');
  }

  const otpId = await deps.verifyOtpBeforeConsume({
    identifier: contact.contact_identifier,
    purpose: 'transfer_consent',
    otp,
  });

  const snapshot = buildTransferableSnapshot({
    full_name: transfer.full_name,
    dob: transfer.dob,
    gender: transfer.gender,
    school_name: transfer.source_school_name,
    school_code: transfer.source_school_code,
    last_class_name: transfer.last_class_name,
    academic_year_name: transfer.academic_year_name,
  });

  return deps.grantTransferConsentTx({
    transferId,
    consentedByUserId: isSigner ? actorUserId : contact.user_id,
    sharedSnapshot: snapshot,
    otpId,
    ipAddress,
  });
};

export const getTransferDetails = async (
  { transferId, targetSchoolId, actorUserId, ipAddress },
  deps = defaultDeps
) => {
  const transfer = await deps.findTransferById(transferId);
  if (!transfer || transfer.target_school_id !== targetSchoolId) {
    throw new ApiError(404, 'Transfer request not found');
  }

  if (!transfer.otp_verified || !transfer.shared_snapshot) {
    return {
      id: transfer.id,
      status: transfer.status,
      otpVerified: false,
      sharedSnapshot: null,
      createdAt: transfer.created_at,
    };
  }

  await deps.recordAuditLog({
    schoolId: targetSchoolId,
    actorUserId,
    entityType: 'student_transfer',
    entityId: transfer.id,
    action: 'transfer.snapshot_accessed',
    ipAddress,
  });

  return {
    id: transfer.id,
    status: transfer.status,
    otpVerified: transfer.otp_verified,
    consentGrantedAt: transfer.consent_granted_at,
    sharedSnapshot: transfer.shared_snapshot,
    targetApplicationId: transfer.target_application_id,
    createdAt: transfer.created_at,
  };
};

export const importConsentedTransfer = async (
  { transferId, targetSchoolId, actorUserId, contactPhone, contactEmail, extraFields, ipAddress },
  deps = defaultDeps
) => {
  const normalizedPhone = contactPhone ? normalizePhone(contactPhone) : null;
  const normalizedEmail = contactEmail ? normalizeEmail(contactEmail) : null;

  if (!normalizedPhone && !normalizedEmail) {
    throw new ApiError(400, 'Contact phone or email is required for School B admission application');
  }

  return deps.importConsentedTransferTx({
    transferId,
    targetSchoolId,
    actorUserId,
    contactPhone: normalizedPhone,
    contactEmail: normalizedEmail,
    extraAdmissionFields: extraFields || {},
    ipAddress,
  });
};
