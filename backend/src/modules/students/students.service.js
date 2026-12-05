import bcrypt from 'bcrypt';
import { ApiError } from '../../utils/ApiError.js';
import { normalizePhone } from '../../utils/identifier.js';
import { findUserByPhone } from '../auth/auth.repository.js';
import { issueOtp, verifyOtpBeforeConsume } from '../otp/otp.service.js';
import {
  activateStudentAccountTx,
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
  promoteStudentEnrollmentTx,
} from './students.repository.js';

const BCRYPT_ROUNDS = 10;

const defaultDeps = {
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
  promoteStudentEnrollmentTx,
  activateStudentAccountTx,
  findUserByPhone,
  issueOtp,
  verifyOtpBeforeConsume,
};

export const evaluateEligibility = (record) => {
  if (!record) {
    throw new ApiError(404, 'Student not found in this school');
  }

  const hasActivatedLogin = record.user_id !== null;

  if (record.student_status !== 'active') {
    return {
      eligible: false,
      reason: 'Student profile is not active',
      hasActivatedLogin,
      currentClassName: record.class_name || null,
      academicYearName: record.academic_year_name || null,
    };
  }

  if (!record.enrollment_id) {
    return {
      eligible: false,
      reason: 'Student has no active academic enrollment',
      hasActivatedLogin,
      currentClassName: null,
      academicYearName: null,
    };
  }

  if (!record.allow_student_login) {
    return {
      eligible: false,
      reason: 'Students below Class 5 are not eligible for independent login',
      hasActivatedLogin,
      currentClassName: record.class_name,
      academicYearName: record.academic_year_name,
    };
  }

  return {
    eligible: true,
    reason: hasActivatedLogin
      ? 'Student login is already active'
      : 'Student is eligible for independent login activation',
    hasActivatedLogin,
    currentClassName: record.class_name,
    academicYearName: record.academic_year_name,
  };
};

export const assertCanAccessStudent = async (
  { userId, schoolRoles, studentId },
  deps = defaultDeps
) => {
  const isStaff = schoolRoles.some((r) => ['admin', 'teacher'].includes(r));
  if (isStaff) return;

  if (schoolRoles.includes('parent')) {
    const linked = await deps.isUserParentOfStudent(userId, studentId);
    if (linked) return;
  }

  throw new ApiError(403, 'You are not authorized to manage this student');
};

export const getStudentLoginEligibility = async (
  { schoolId, studentId, actorUserId, actorRoles },
  deps = defaultDeps
) => {
  const record = await deps.findStudentWithActiveEnrollment(studentId, schoolId);
  const eligibility = evaluateEligibility(record);

  if (actorUserId && actorRoles) {
    const isSelf = record.user_id === actorUserId;
    if (!isSelf) {
      await assertCanAccessStudent(
        { userId: actorUserId, schoolRoles: actorRoles, studentId },
        deps
      );
    }
  }

  return {
    studentId: record.id,
    scholarNumber: record.scholar_number,
    fullName: record.full_name,
    ...eligibility,
  };
};

export const assertStudentReadyForActivation = async (
  { schoolId, studentId },
  deps = defaultDeps
) => {
  const record = await deps.findStudentWithActiveEnrollment(studentId, schoolId);
  const eligibility = evaluateEligibility(record);

  if (!eligibility.eligible) {
    throw new ApiError(403, eligibility.reason);
  }
  if (eligibility.hasActivatedLogin) {
    throw new ApiError(409, 'Student login account is already activated');
  }

  return record;
};

export const promoteStudent = async (
  {
    schoolId,
    studentId,
    targetAcademicYearId,
    targetClassId,
    targetSectionId,
    rollNumber,
    outcomeStatus,
  },
  deps = defaultDeps
) => {
  const result = await deps.promoteStudentEnrollmentTx({
    schoolId,
    studentId,
    targetAcademicYearId,
    targetClassId,
    targetSectionId,
    rollNumber,
    outcomeStatus,
  });

  const updatedRecord = await deps.findStudentWithActiveEnrollment(studentId, schoolId);
  const loginEligibility = evaluateEligibility(updatedRecord);

  // Note: Do not auto-create credentials upon promotion; student must verify phone + activate.
  return {
    enrollment: result.enrollment,
    targetClass: result.targetClass,
    targetAcademicYear: result.targetAcademicYear,
    loginEligibility,
  };
};

const prepareStudentActivation = async (
  { schoolId, studentId, phone, actorUserId, actorRoles },
  deps
) => {
  await assertCanAccessStudent(
    { userId: actorUserId, schoolRoles: actorRoles, studentId },
    deps
  );
  await assertStudentReadyForActivation({ schoolId, studentId }, deps);

  const normalizedPhone = normalizePhone(phone);
  const existingUser = await deps.findUserByPhone(normalizedPhone);
  if (existingUser) {
    throw new ApiError(409, 'Phone number is already registered to an account');
  }

  return normalizedPhone;
};

export const requestStudentActivationOtp = async (
  { schoolId, studentId, phone, actorUserId, actorRoles },
  deps = defaultDeps
) => {
  const normalizedPhone = await prepareStudentActivation(
    { schoolId, studentId, phone, actorUserId, actorRoles },
    deps
  );

  return deps.issueOtp({
    identifier: normalizedPhone,
    purpose: 'student_phone_verify',
  });
};

export const verifyAndActivateStudentLogin = async (
  { schoolId, studentId, phone, otp, password, actorUserId, actorRoles },
  deps = defaultDeps
) => {
  const normalizedPhone = await prepareStudentActivation(
    { schoolId, studentId, phone, actorUserId, actorRoles },
    deps
  );

  const otpId = await deps.verifyOtpBeforeConsume({
    identifier: normalizedPhone,
    purpose: 'student_phone_verify',
    otp,
  });

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const user = await deps.activateStudentAccountTx({
    schoolId,
    studentId,
    phone: normalizedPhone,
    passwordHash,
    otpId,
  });

  return {
    studentId,
    schoolId,
    user,
    role: 'student',
  };
};
