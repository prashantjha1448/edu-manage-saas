import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { ApiError } from '../../utils/ApiError.js';
import { detectIdentifierType } from '../../utils/identifier.js';
import { loginLockout } from '../../utils/loginLockout.js';
import {
  signAccessToken,
  signMobile2faToken,
  signRefreshToken,
  verifyMobile2faToken,
  verifyRefreshToken,
} from '../../utils/jwt.js';
import {
  consumeVerifiedOtp,
  issueOtp,
  verifyOtpBeforeConsume,
} from '../otp/otp.service.js';
import {
  findRefreshTokenByHash,
  findUserByEmail,
  findUserById,
  findUserByPhone,
  findUserContexts,
  findUsersByCode,
  findUserSchoolRoles,
  revokeAllUserRefreshTokens,
  revokeRefreshToken,
  saveRefreshToken,
} from './auth.repository.js';

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const issueSessionTokens = async (
  { userId, clientType = 'web', userAgent, ipAddress },
  deps = { saveRefreshToken }
) => {
  const normalizedClientType = clientType === 'mobile' ? 'mobile' : 'web';
  const accessToken = signAccessToken({ userId, clientType: normalizedClientType });
  const refreshToken = signRefreshToken({ userId, clientType: normalizedClientType });
  const refreshTokenHash = hashToken(refreshToken);

  await deps.saveRefreshToken({
    userId,
    tokenHash: refreshTokenHash,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    userAgent,
    ipAddress,
  });

  return { accessToken, refreshToken, refreshTokenHash };
};

const resolveUserByIdentifier = async (
  identifier,
  schoolCode,
  deps = { findUserByEmail, findUserByPhone, findUsersByCode }
) => {
  const { type, value } = detectIdentifierType(identifier);

  if (type === 'email') return deps.findUserByEmail(value);
  if (type === 'phone') return deps.findUserByPhone(value);

  const matches = await deps.findUsersByCode(value, schoolCode);
  if (matches.length === 0) return null;

  const uniqueUserIds = new Set(matches.map((row) => row.id));
  if (uniqueUserIds.size > 1) {
    throw new ApiError(
      409,
      'Multiple accounts match this ID. Please provide your school code.'
    );
  }

  return matches[0];
};

const defaultAuthDeps = {
  findUserByEmail,
  findUserByPhone,
  findUsersByCode,
  findUserSchoolRoles,
  findUserById,
  saveRefreshToken,
  findRefreshTokenByHash,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
};

export const loginWithPassword = async (
  {
    identifier,
    password,
    schoolCode,
    clientType = 'web',
    userAgent,
    ipAddress,
  },
  deps = defaultAuthDeps
) => {
  const lockout = deps.loginLockout || loginLockout;
  const lockoutKey = detectIdentifierType(identifier).value;
  await lockout.assertNotLocked(lockoutKey);

  const user = await resolveUserByIdentifier(identifier, schoolCode, deps);

  if (!user || !user.is_active || !user.password_hash) {
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Invalid credentials');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordValid) {
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Invalid credentials');
  }

  await lockout.clearFailures(lockoutKey);

  const normalizedClientType = clientType === 'mobile' ? 'mobile' : 'web';
  const allRoles = await deps.findUserSchoolRoles(user.id);
  const nonAdminRoles = allRoles.filter((r) => r.role !== 'admin');

  if (
    normalizedClientType === 'mobile' &&
    allRoles.some((r) => r.role === 'admin') &&
    nonAdminRoles.length === 0
  ) {
    throw new ApiError(403, 'Admin access web par hai');
  }

  const roles = normalizedClientType === 'mobile' ? nonAdminRoles : allRoles;

  const { accessToken, refreshToken } = await issueSessionTokens(
    {
      userId: user.id,
      clientType: normalizedClientType,
      userAgent,
      ipAddress,
    },
    deps
  );

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    roles,
    clientType: normalizedClientType,
    accessToken,
    refreshToken,
  };
};

export const initiateMobileLoginWith2fa = async (
  { identifier, password, schoolCode },
  deps = defaultAuthDeps
) => {
  const lockout = deps.loginLockout || loginLockout;
  const lockoutKey = detectIdentifierType(identifier).value;
  await lockout.assertNotLocked(lockoutKey);

  const user = await resolveUserByIdentifier(identifier, schoolCode, deps);

  if (!user || !user.is_active || !user.password_hash) {
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Invalid credentials');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordValid) {
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Invalid credentials');
  }

  await lockout.clearFailures(lockoutKey);

  const allRoles = await deps.findUserSchoolRoles(user.id);
  const nonAdminRoles = allRoles.filter((r) => r.role !== 'admin');

  if (allRoles.some((r) => r.role === 'admin') && nonAdminRoles.length === 0) {
    throw new ApiError(403, 'Admin access web par hai');
  }

  const mfaIdentifier = user.email || user.phone || `user:${user.id}`;
  const otpResult = await (deps.issueOtp || issueOtp)({
    identifier: mfaIdentifier,
    purpose: 'mobile_login_2fa',
  });
  const mfaToken = signMobile2faToken({
    userId: user.id,
    clientType: 'mobile',
    mfaIdentifier,
  });

  return {
    requires2fa: true,
    mfaToken,
    channel: user.phone ? 'phone' : 'email',
    expiresInSeconds: otpResult.expiresInSeconds,
    ...(otpResult.devOtp && { devOtp: otpResult.devOtp }),
  };
};

export const verifyMobileLogin2fa = async (
  { mfaToken, otp, userAgent, ipAddress },
  deps = defaultAuthDeps
) => {
  const decoded = verifyMobile2faToken(mfaToken);
  if (decoded.clientType !== 'mobile' || !decoded.mfaIdentifier) {
    throw new ApiError(401, 'Invalid mobile 2FA challenge token');
  }

  const otpId = await (deps.verifyOtpBeforeConsume || verifyOtpBeforeConsume)({
    identifier: decoded.mfaIdentifier,
    purpose: 'mobile_login_2fa',
    otp,
  });
  await (deps.consumeVerifiedOtp || consumeVerifiedOtp)(otpId);

  const user = await deps.findUserById(decoded.userId);
  if (!user || !user.is_active) {
    throw new ApiError(401, 'Account not found or inactive');
  }

  const allRoles = await deps.findUserSchoolRoles(user.id);
  const nonAdminRoles = allRoles.filter((r) => r.role !== 'admin');
  if (allRoles.some((r) => r.role === 'admin') && nonAdminRoles.length === 0) {
    throw new ApiError(403, 'Admin access web par hai');
  }

  const { accessToken, refreshToken } = await issueSessionTokens(
    {
      userId: user.id,
      clientType: 'mobile',
      userAgent,
      ipAddress,
    },
    deps
  );

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    roles: nonAdminRoles,
    clientType: 'mobile',
    accessToken,
    refreshToken,
  };
};

export const refreshSession = async (
  { rawRefreshToken, userAgent, ipAddress },
  deps = defaultAuthDeps
) => {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'Refresh token missing');
  }

  const decoded = verifyRefreshToken(rawRefreshToken);
  const clientType = decoded.clientType === 'mobile' ? 'mobile' : 'web';
  const oldTokenHash = hashToken(rawRefreshToken);
  const stored = await deps.findRefreshTokenByHash(oldTokenHash);

  if (!stored) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  if (stored.revoked_at) {
    await deps.revokeAllUserRefreshTokens(stored.user_id);
    throw new ApiError(401, 'Session compromised. Please log in again.');
  }

  if (new Date(stored.expires_at) <= new Date()) {
    throw new ApiError(401, 'Refresh token expired');
  }

  const user = await deps.findUserById(decoded.userId);
  if (!user || !user.is_active) {
    throw new ApiError(401, 'Account is inactive');
  }

  const { accessToken, refreshToken, refreshTokenHash } = await issueSessionTokens(
    {
      userId: user.id,
      clientType,
      userAgent,
      ipAddress,
    },
    deps
  );

  await deps.revokeRefreshToken(oldTokenHash, refreshTokenHash);

  return { accessToken, refreshToken, clientType };
};

export const logoutUser = async (rawRefreshToken) => {
  if (!rawRefreshToken) return;
  await revokeRefreshToken(hashToken(rawRefreshToken));
};

export const getCurrentUser = async (
  userId,
  clientType = 'web',
  deps = { findUserById, findUserSchoolRoles }
) => {
  const user = await deps.findUserById(userId);
  if (!user || !user.is_active) {
    throw new ApiError(401, 'User not found or inactive');
  }
  const allRoles = await deps.findUserSchoolRoles(user.id);
  const roles =
    clientType === 'mobile'
      ? allRoles.filter((r) => r.role !== 'admin')
      : allRoles;
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      is_active: user.is_active,
    },
    roles,
    clientType: clientType === 'mobile' ? 'mobile' : 'web',
  };
};

/**
 * Derives all active school-scoped profiles and switchable contexts for the authenticated user.
 */
export const getMyContexts = async (
  userId,
  deps = { findUserById, findUserContexts }
) => {
  const user = await deps.findUserById(userId);
  if (!user || !user.is_active) {
    throw new ApiError(401, 'User not found or inactive');
  }

  const raw = await deps.findUserContexts(user.id);

  const teacherProfiles = raw.teachers.map((row) => ({
    type: 'teacher',
    contextId: Number(row.context_id),
    schoolId: Number(row.school_id),
    schoolCode: row.school_code,
    schoolName: row.school_name,
    employeeCode: row.employee_code,
    qualification: row.qualification ?? null,
    specialization: row.specialization ?? null,
  }));

  const studentProfiles = raw.students.map((row) => ({
    type: 'student',
    contextId: Number(row.context_id),
    schoolId: Number(row.school_id),
    schoolCode: row.school_code,
    schoolName: row.school_name,
    scholarNumber: row.scholar_number,
    fullName: row.full_name,
  }));

  const guardProfiles = raw.staff
    .filter((row) => row.staff_type === 'guard')
    .map((row) => ({
      type: 'guard',
      contextId: Number(row.context_id),
      schoolId: Number(row.school_id),
      schoolCode: row.school_code,
      schoolName: row.school_name,
      employeeCode: row.employee_code,
      fullName: row.full_name,
    }));

  const driverProfiles = raw.staff
    .filter((row) => row.staff_type === 'driver')
    .map((row) => ({
      type: 'driver',
      contextId: Number(row.context_id),
      schoolId: Number(row.school_id),
      schoolCode: row.school_code,
      schoolName: row.school_name,
      employeeCode: row.employee_code,
      fullName: row.full_name,
    }));

  const parentChildren = raw.parentChildren.map((row) => ({
    type: 'parent',
    contextId: Number(row.context_id),
    parentId: Number(row.parent_id),
    schoolId: Number(row.school_id),
    schoolCode: row.school_code,
    schoolName: row.school_name,
    student: {
      id: Number(row.student_id),
      scholarNumber: row.scholar_number,
      fullName: row.full_name,
      relationship: row.relationship,
      isPrimaryContact: Boolean(row.is_primary_contact),
      canPickup: Boolean(row.can_pickup),
    },
  }));

  const contexts = [
    ...teacherProfiles,
    ...studentProfiles,
    ...parentChildren,
    ...guardProfiles,
    ...driverProfiles,
  ];

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    contexts,
    profiles: {
      teacher: teacherProfiles,
      student: studentProfiles,
      parent:
        raw.parentId || parentChildren.length > 0
          ? {
              parentId: raw.parentId ?? parentChildren[0]?.parentId ?? null,
              children: parentChildren,
            }
          : null,
      guard: guardProfiles,
      driver: driverProfiles,
    },
  };
};
