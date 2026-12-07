import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { ApiError } from '../../utils/ApiError.js';
import { detectIdentifierType } from '../../utils/identifier.js';
import { logger } from '../../utils/logger.js';
import { loginLockout } from '../../utils/loginLockout.js';
import { sendPasswordResetEmail } from '../../utils/mailer.js';
import {
  signAccessToken,
  signMobile2faToken,
  signRefreshToken,
  signSchoolAdminMfaToken,
  verifyMobile2faToken,
  verifyRefreshToken,
  verifySchoolAdminMfaToken,
} from '../../utils/jwt.js';
import {
  buildOtpAuthUri,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from '../../utils/totp.js';
import {
  consumeVerifiedOtp,
  issueOtp,
  verifyOtpBeforeConsume,
} from '../otp/otp.service.js';
import { parseUserAgent } from '../../utils/clientDevice.js';
import {
  findRefreshTokenByHash,
  findSchoolIdByCode,
  findUserByEmail,
  findUserById,
  findUserByPhone,
  findUserContexts,
  findUsersByCode,
  findUserSchoolRoles,
  markUserLastLogin,
  recordLoginHistoryEntry,
  revokeAllUserRefreshTokens,
  revokeRefreshToken,
  saveRefreshToken,
  saveUserTotpEnrollment,
} from './auth.repository.js';
import {
  acceptSchoolAdminInviteTx,
  consumePasswordResetTokenTx,
  ensureInviteTotpSecretTx,
  findActiveInvitationByHash,
  savePasswordResetTokenTx,
} from './auth.adminOnboarding.repository.js';

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const safeRecordLoginHistory = async (deps, entry) => {
  if (typeof deps?.recordLoginHistoryEntry !== 'function') return;
  try {
    const parsedUa = parseUserAgent(entry.userAgent);
    await deps.recordLoginHistoryEntry({
      ...entry,
      browser: entry.browser || parsedUa.browser,
      os: entry.os || parsedUa.os,
      deviceType: entry.deviceType || parsedUa.deviceType,
    });
  } catch {
    // Do not block auth responses if login history insert fails in non-standard contexts
  }
};

const safeResolveSchoolIdForHistory = async (deps, { userId = null, roles = null, schoolCode = null } = {}) => {
  try {
    if (Array.isArray(roles) && roles[0]?.school_id) return Number(roles[0].school_id);
    if (userId && typeof deps?.findUserSchoolRoles === 'function') {
      const userRoles = await deps.findUserSchoolRoles(userId);
      if (userRoles?.[0]?.school_id) return Number(userRoles[0].school_id);
    }
    if (schoolCode && typeof deps?.findSchoolIdByCode === 'function') {
      return await deps.findSchoolIdByCode(schoolCode);
    }
  } catch {
    return null;
  }
  return null;
};

const issueSessionTokens = async (
  {
    userId,
    clientType = 'web',
    userAgent,
    ipAddress,
    approxLocation = null,
    schoolId = null,
    sessionId = null,
  },
  deps = { saveRefreshToken }
) => {
  const normalizedClientType = clientType === 'mobile' ? 'mobile' : 'web';
  const resolvedSessionId = sessionId || crypto.randomUUID();
  const accessToken = signAccessToken({
    userId,
    clientType: normalizedClientType,
    sessionId: resolvedSessionId,
  });
  const refreshToken = signRefreshToken({
    userId,
    clientType: normalizedClientType,
    sessionId: resolvedSessionId,
  });
  const refreshTokenHash = hashToken(refreshToken);
  const { browser, os, deviceType } = parseUserAgent(userAgent);

  await deps.saveRefreshToken({
    userId,
    tokenHash: refreshTokenHash,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    userAgent,
    ipAddress,
    sessionId: resolvedSessionId,
    schoolId,
    browser,
    os,
    deviceType,
    approxLocation,
  });

  return { accessToken, refreshToken, refreshTokenHash, sessionId: resolvedSessionId };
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
  findSchoolIdByCode,
  recordLoginHistoryEntry,
  markUserLastLogin,
  saveRefreshToken,
  saveUserTotpEnrollment,
  findRefreshTokenByHash,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  findActiveInvitationByHash,
  ensureInviteTotpSecretTx,
  acceptSchoolAdminInviteTx,
  savePasswordResetTokenTx,
  consumePasswordResetTokenTx,
};

const logDevAuthRejection = (reason, meta = {}) => {
  if (process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test') {
    return;
  }
  logger.warn('Auth login rejected (dev diagnostic)', { reason, ...meta });
};

const verifyCredentialsWithLockout = async (
  { identifier, password, schoolCode, userAgent = null, ipAddress = null, approxLocation = null, clientType = 'web' },
  deps = defaultAuthDeps
) => {
  const lockout = deps.loginLockout || loginLockout;
  const detected = detectIdentifierType(identifier);
  const lockoutKey = detected.value;
  await lockout.assertNotLocked(lockoutKey);

  const user = await resolveUserByIdentifier(identifier, schoolCode, deps);

  if (user && user.account_status === 'suspended') {
    const schoolId = await safeResolveSchoolIdForHistory(deps, { userId: user.id, schoolCode });
    await safeRecordLoginHistory(deps, {
      schoolId,
      userId: user.id,
      identifierAttempted: identifier,
      status: 'failed',
      failureReason: 'account_suspended',
      ipAddress,
      approxLocation,
      userAgent,
      clientType,
    });
    throw new ApiError(403, 'This account has been suspended by your school administrator');
  }

  if (!user || !user.is_active || !user.password_hash) {
    const reason = !user
      ? 'user_not_found'
      : user.account_status === 'invited' || !user.password_hash
        ? 'account_invited_password_not_set'
        : 'user_inactive';
    logDevAuthRejection(reason, {
      identifierType: detected.type,
      hasSchoolCode: Boolean(schoolCode),
      ...(user?.id ? { userId: user.id } : {}),
    });
    const schoolId = await safeResolveSchoolIdForHistory(deps, { userId: user?.id || null, schoolCode });
    await safeRecordLoginHistory(deps, {
      schoolId,
      userId: user?.id || null,
      identifierAttempted: identifier,
      status: 'failed',
      failureReason: reason,
      ipAddress,
      approxLocation,
      userAgent,
      clientType,
    });
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Invalid credentials');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordValid) {
    logDevAuthRejection('password_mismatch', {
      userId: user.id,
      identifierType: detected.type,
      hasLeadingOrTrailingWhitespace: password !== password.trim(),
      passwordLength: password.length,
    });
    const schoolId = await safeResolveSchoolIdForHistory(deps, { userId: user.id, schoolCode });
    await safeRecordLoginHistory(deps, {
      schoolId,
      userId: user.id,
      identifierAttempted: identifier,
      status: 'failed',
      failureReason: 'password_mismatch',
      ipAddress,
      approxLocation,
      userAgent,
      clientType,
    });
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Invalid credentials');
  }

  await lockout.clearFailures(lockoutKey);
  return user;
};

export const loginWithPassword = async (
  {
    identifier,
    password,
    schoolCode,
    clientType = 'web',
    userAgent,
    ipAddress,
    approxLocation = null,
  },
  deps = defaultAuthDeps
) => {
  const user = await verifyCredentialsWithLockout(
    { identifier, password, schoolCode, userAgent, ipAddress, approxLocation, clientType },
    deps
  );

  const normalizedClientType = clientType === 'mobile' ? 'mobile' : 'web';
  const allRoles = await deps.findUserSchoolRoles(user.id);
  const MOBILE_PORTAL_ROLES = new Set(['teacher', 'student', 'parent', 'guard', 'driver']);
  const nonAdminRoles = allRoles.filter((r) => MOBILE_PORTAL_ROLES.has(r.role));
  const hasAdminRole = allRoles.some((r) => r.role === 'admin');
  const primarySchoolId = await safeResolveSchoolIdForHistory(deps, { userId: user.id, roles: allRoles, schoolCode });

  if (
    normalizedClientType === 'mobile' &&
    nonAdminRoles.length === 0
  ) {
    await safeRecordLoginHistory(deps, {
      schoolId: primarySchoolId,
      userId: user.id,
      identifierAttempted: identifier,
      status: 'failed',
      failureReason: 'admin_web_only',
      ipAddress,
      approxLocation,
      userAgent,
      clientType: normalizedClientType,
    });
    throw new ApiError(403, 'Admin access web par hai');
  }

  // Mandatory TOTP 2FA challenge for School Admins signing in on Web
  if (
    normalizedClientType === 'web' &&
    hasAdminRole &&
    (user.totp_enabled || user.must_setup_2fa)
  ) {
    let secret = user.totp_secret;
    let setupRequired = Boolean(user.must_setup_2fa || !secret);
    if (!secret) {
      secret = generateTotpSecret();
      setupRequired = true;
      await (deps.saveUserTotpEnrollment || saveUserTotpEnrollment)({
        userId: user.id,
        totpSecret: secret,
        activate: false,
      });
    }
    const mfaToken = signSchoolAdminMfaToken({ userId: user.id, setupRequired });
    return {
      requires2fa: true,
      setupRequired,
      mfaToken,
      user: { id: user.id, name: user.name, email: user.email },
      ...(setupRequired && {
        otpauthUri: buildOtpAuthUri({
          secret,
          email: user.email || user.phone || `admin-${user.id}`,
          issuer: 'SchoolHub School Admin',
        }),
        manualSecret: secret,
      }),
      ...(process.env.NODE_ENV !== 'production' && {
        devTotpCode: generateTotpCode(secret),
      }),
    };
  }

  const roles = normalizedClientType === 'mobile' ? nonAdminRoles : allRoles;

  const { accessToken, refreshToken, sessionId } = await issueSessionTokens(
    {
      userId: user.id,
      clientType: normalizedClientType,
      userAgent,
      ipAddress,
      approxLocation,
      schoolId: primarySchoolId,
    },
    deps
  );

  await safeRecordLoginHistory(deps, {
    schoolId: primarySchoolId,
    userId: user.id,
    identifierAttempted: identifier,
    status: 'success',
    ipAddress,
    approxLocation,
    userAgent,
    sessionId,
    clientType: normalizedClientType,
  });
  await deps.markUserLastLogin?.(user.id, ipAddress).catch?.(() => {});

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
  const user = await verifyCredentialsWithLockout(
    { identifier, password, schoolCode },
    deps
  );

  const allRoles = await deps.findUserSchoolRoles(user.id);
  const MOBILE_PORTAL_ROLES = new Set(['teacher', 'student', 'parent', 'guard', 'driver']);
  const nonAdminRoles = allRoles.filter((r) => MOBILE_PORTAL_ROLES.has(r.role));

  if (nonAdminRoles.length === 0) {
    throw new ApiError(403, 'Admin access web par hai');
  }

  const mfaIdentifier = user.email || user.phone || `user:${user.id}`;
  const otpResult = await (deps.issueOtp || issueOtp)({
    identifier: mfaIdentifier,
    purpose: 'mobile_login_2fa',
    recipientName: user.name,
    deliveryEmail: user.email || null,
  });
  const mfaToken = signMobile2faToken({
    userId: user.id,
    clientType: 'mobile',
    mfaIdentifier,
  });

  return {
    requires2fa: true,
    mfaToken,
    channel: mfaIdentifier.includes('@') ? 'email' : 'phone',
    expiresInSeconds: otpResult.expiresInSeconds,
    ...(otpResult.emailDelivery && { emailDelivery: otpResult.emailDelivery }),
    ...(otpResult.devOtp && { devOtp: otpResult.devOtp }),
  };
};

export const verifyMobileLogin2fa = async (
  { mfaToken, otp, userAgent, ipAddress, approxLocation = null },
  deps = defaultAuthDeps
) => {
  const decoded = verifyMobile2faToken(mfaToken);
  if (decoded.clientType !== 'mobile' || !decoded.mfaIdentifier) {
    throw new ApiError(401, 'Invalid mobile 2FA challenge token');
  }

  try {
    const otpId = await (deps.verifyOtpBeforeConsume || verifyOtpBeforeConsume)({
      identifier: decoded.mfaIdentifier,
      purpose: 'mobile_login_2fa',
      otp,
    });
    await (deps.consumeVerifiedOtp || consumeVerifiedOtp)(otpId);
  } catch (err) {
    await safeRecordLoginHistory(deps, {
      userId: decoded.userId,
      identifierAttempted: decoded.mfaIdentifier,
      status: 'failed',
      failureReason: 'mobile_2fa_failed',
      ipAddress,
      approxLocation,
      userAgent,
      clientType: 'mobile',
    });
    throw err;
  }

  const user = await deps.findUserById(decoded.userId);
  if (!user || !user.is_active || user.account_status === 'suspended') {
    throw new ApiError(401, 'Account not found or inactive');
  }

  const allRoles = await deps.findUserSchoolRoles(user.id);
  const MOBILE_PORTAL_ROLES = new Set(['teacher', 'student', 'parent', 'guard', 'driver']);
  const nonAdminRoles = allRoles.filter((r) => MOBILE_PORTAL_ROLES.has(r.role));
  if (nonAdminRoles.length === 0) {
    throw new ApiError(403, 'Admin access web par hai');
  }

  const primarySchoolId = nonAdminRoles[0]?.school_id ? Number(nonAdminRoles[0].school_id) : null;
  const { accessToken, refreshToken, sessionId } = await issueSessionTokens(
    {
      userId: user.id,
      clientType: 'mobile',
      userAgent,
      ipAddress,
      approxLocation,
      schoolId: primarySchoolId,
    },
    deps
  );

  await safeRecordLoginHistory(deps, {
    schoolId: primarySchoolId,
    userId: user.id,
    identifierAttempted: decoded.mfaIdentifier,
    status: 'success',
    ipAddress,
    approxLocation,
    userAgent,
    sessionId,
    clientType: 'mobile',
  });
  await deps.markUserLastLogin?.(user.id, ipAddress).catch?.(() => {});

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
  const MOBILE_PORTAL_ROLES = new Set(['teacher', 'student', 'parent', 'guard', 'driver']);
  const roles =
    clientType === 'mobile'
      ? allRoles.filter((r) => MOBILE_PORTAL_ROLES.has(r.role))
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
    schoolLogoUrl: row.school_logo_url ?? null,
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
    schoolLogoUrl: row.school_logo_url ?? null,
    scholarNumber: row.scholar_number,
    fullName: row.full_name,
    academicYearId: row.academic_year_id ? Number(row.academic_year_id) : null,
    classId: row.class_id ? Number(row.class_id) : null,
    sectionId: row.section_id ? Number(row.section_id) : null,
    className: row.class_name ?? null,
    sectionName: row.section_name ?? null,
    rollNumber: row.roll_number ? Number(row.roll_number) : null,
  }));

  const guardProfiles = raw.staff
    .filter((row) => row.staff_type === 'guard')
    .map((row) => ({
      type: 'guard',
      contextId: Number(row.context_id),
      schoolId: Number(row.school_id),
      schoolCode: row.school_code,
      schoolName: row.school_name,
      schoolLogoUrl: row.school_logo_url ?? null,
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
      schoolLogoUrl: row.school_logo_url ?? null,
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
    schoolLogoUrl: row.school_logo_url ?? null,
    student: {
      id: Number(row.student_id),
      scholarNumber: row.scholar_number,
      fullName: row.full_name,
      relationship: row.relationship,
      isPrimaryContact: Boolean(row.is_primary_contact),
      canPickup: Boolean(row.can_pickup),
      academicYearId: row.academic_year_id ? Number(row.academic_year_id) : null,
      classId: row.class_id ? Number(row.class_id) : null,
      sectionId: row.section_id ? Number(row.section_id) : null,
      className: row.class_name ?? null,
      sectionName: row.section_name ?? null,
      rollNumber: row.roll_number ? Number(row.roll_number) : null,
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

const maskEmail = (email) => {
  const str = String(email || '').trim();
  const [local, domain] = str.split('@');
  if (!domain) return '***';
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
};

export const requestSchoolAdminEmailOtp = async (
  { mfaToken },
  deps = defaultAuthDeps
) => {
  const decoded = verifySchoolAdminMfaToken(mfaToken);
  const user = await deps.findUserById(decoded.userId);
  if (!user || !user.is_active || !user.email) {
    throw new ApiError(400, 'No verified email address on this school admin account');
  }

  const otpResult = await (deps.issueOtp || issueOtp)({
    identifier: user.email,
    purpose: 'school_admin_login_2fa',
    recipientName: user.name,
    deliveryEmail: user.email,
  });

  return {
    sent: true,
    maskedEmail: maskEmail(user.email),
    expiresInSeconds: otpResult.expiresInSeconds,
    emailDelivery: otpResult.emailDelivery,
    ...(otpResult.devOtp && { devOtp: otpResult.devOtp }),
  };
};

export const verifySchoolAdminWeb2fa = async (
  { mfaToken, totpCode, emailOtp, userAgent, ipAddress, approxLocation = null },
  deps = defaultAuthDeps
) => {
  const decoded = verifySchoolAdminMfaToken(mfaToken);
  const lockout = deps.loginLockout || loginLockout;
  const lockoutKey = `mfa:school:${decoded.userId}`;
  await lockout.assertNotLocked(lockoutKey);

  const user = await deps.findUserById(decoded.userId);
  if (!user || !user.is_active || user.account_status === 'suspended') {
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'School admin 2FA verification failed');
  }

  const roles = deps.findUserSchoolRoles
    ? await deps.findUserSchoolRoles(user.id)
    : [];
  const primarySchoolId = await safeResolveSchoolIdForHistory(deps, { userId: user.id, roles });

  if (emailOtp) {
    if (!user.email) {
      await lockout.recordFailure(lockoutKey);
      throw new ApiError(401, 'Email OTP verification unavailable for this user');
    }
    try {
      const otpId = await (deps.verifyOtpBeforeConsume || verifyOtpBeforeConsume)({
        identifier: user.email,
        purpose: 'school_admin_login_2fa',
        otp: emailOtp,
      });
      await (deps.consumeVerifiedOtp || consumeVerifiedOtp)(otpId);
    } catch (err) {
      await safeRecordLoginHistory(deps, {
        schoolId: primarySchoolId,
        userId: user.id,
        identifierAttempted: user.email,
        status: 'failed',
        failureReason: '2fa_email_otp_failed',
        ipAddress,
        approxLocation,
        userAgent,
        clientType: 'web',
      });
      await lockout.recordFailure(lockoutKey);
      throw err;
    }
  } else {
    if (!user.totp_secret || !verifyTotpCode({ secret: user.totp_secret, code: totpCode })) {
      await safeRecordLoginHistory(deps, {
        schoolId: primarySchoolId,
        userId: user.id,
        identifierAttempted: user.email || user.phone,
        status: 'failed',
        failureReason: '2fa_totp_failed',
        ipAddress,
        approxLocation,
        userAgent,
        clientType: 'web',
      });
      await lockout.recordFailure(lockoutKey);
      throw new ApiError(401, 'Invalid 6-digit TOTP authenticator code');
    }
    await (deps.saveUserTotpEnrollment || saveUserTotpEnrollment)({
      userId: user.id,
      activate: true,
    });
  }
  await lockout.clearFailures(lockoutKey);

  const { accessToken, refreshToken, sessionId } = await issueSessionTokens(
    { userId: user.id, clientType: 'web', userAgent, ipAddress, approxLocation, schoolId: primarySchoolId },
    deps
  );

  await safeRecordLoginHistory(deps, {
    schoolId: primarySchoolId,
    userId: user.id,
    identifierAttempted: user.email || user.phone,
    status: 'success',
    ipAddress,
    approxLocation,
    userAgent,
    sessionId,
    clientType: 'web',
  });
  await deps.markUserLastLogin?.(user.id, ipAddress).catch?.(() => {});

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    roles,
    clientType: 'web',
    accessToken,
    refreshToken,
  };
};

export const inspectAdminInviteToken = async (rawToken, deps = defaultAuthDeps) => {
  if (!rawToken || String(rawToken).trim().length < 32) {
    throw new ApiError(400, 'Invalid invitation token format');
  }
  const tokenHash = hashToken(rawToken.trim());
  const invite = await (deps.findActiveInvitationByHash || findActiveInvitationByHash)(tokenHash);
  if (!invite) {
    throw new ApiError(404, 'Invitation link not found');
  }
  if (invite.revoked_at) {
    throw new ApiError(410, 'This administrator invitation has been revoked');
  }
  if (invite.consumed_at) {
    throw new ApiError(409, 'This single-use administrator invitation has already been accepted');
  }
  if (new Date(invite.expires_at) <= new Date()) {
    throw new ApiError(410, 'This 48-hour invitation has expired. Request a new invitation.');
  }

  let totpSecret = invite.totp_secret;
  if (!totpSecret && invite.invited_user_id) {
    totpSecret = generateTotpSecret();
    await (deps.ensureInviteTotpSecretTx || ensureInviteTotpSecretTx)({
      userId: invite.invited_user_id,
      totpSecret,
    });
  }

  return {
    id: invite.id,
    schoolId: invite.school_id,
    schoolName: invite.school_name,
    schoolCode: invite.school_code,
    name: invite.name,
    email: invite.email,
    designation: invite.designation,
    isPrimaryAdmin: invite.is_primary_admin,
    expiresAt: invite.expires_at,
    otpauthUri: totpSecret
      ? buildOtpAuthUri({
          secret: totpSecret,
          email: invite.email,
          issuer: `SchoolHub (${invite.school_code})`,
        })
      : null,
    manualSecret: totpSecret || null,
    ...(process.env.NODE_ENV !== 'production' &&
      totpSecret && {
        devTotpCode: generateTotpCode(totpSecret),
      }),
  };
};

export const acceptAdminInvite = async (
  { token, password, totpCode, userAgent, ipAddress },
  deps = defaultAuthDeps
) => {
  const tokenHash = hashToken(token.trim());
  const passwordHash = await bcrypt.hash(password, 10);

  const accepted = await (deps.acceptSchoolAdminInviteTx || acceptSchoolAdminInviteTx)({
    tokenHash,
    passwordHash,
    verifyTotpFn: (secret) => verifyTotpCode({ secret, code: totpCode }),
    ipAddress,
  });

  const roles = await deps.findUserSchoolRoles(accepted.user.id);
  const { accessToken, refreshToken } = await issueSessionTokens(
    { userId: accepted.user.id, clientType: 'web', userAgent, ipAddress },
    deps
  );

  return {
    user: {
      id: accepted.user.id,
      name: accepted.user.name,
      email: accepted.user.email,
      phone: accepted.user.phone,
    },
    roles,
    clientType: 'web',
    accessToken,
    refreshToken,
  };
};

export const requestSelfPasswordReset = async (
  { email, ipAddress },
  deps = defaultAuthDeps
) => {
  const normalized = email.trim().toLowerCase();
  const user = await deps.findUserByEmail(normalized);
  if (!user || !user.is_active) {
    return {
      accepted: true,
      message: 'If an active account exists for this email, password reset instructions have been issued.',
    };
  }

  const rawResetToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawResetToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  await (deps.savePasswordResetTokenTx || savePasswordResetTokenTx)({
    userId: user.id,
    tokenHash,
    expiresAt,
    ipAddress,
  });

  const webBase = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '');
  const resetUrl = `${webBase}/reset-password?token=${encodeURIComponent(rawResetToken)}`;
  let emailDelivery = { sent: false, mode: 'console' };
  try {
    emailDelivery = await (deps.sendPasswordResetEmail || sendPasswordResetEmail)({
      to: user.email,
      recipientName: user.name,
      resetUrl,
      expiresMinutes: 30,
    });
  } catch (err) {
    logger.warn('[PasswordReset] Email delivery failed', { error: err.message });
  }

  return {
    accepted: true,
    message: 'If an active account exists for this email, password reset instructions have been issued.',
    emailDelivery,
    ...(process.env.NODE_ENV !== 'production' && { devResetToken: rawResetToken }),
  };
};

export const confirmSelfPasswordReset = async (
  { token, newPassword, totpCode = null, ipAddress },
  deps = defaultAuthDeps
) => {
  const tokenHash = hashToken(token.trim());
  const passwordHash = await bcrypt.hash(newPassword, 10);

  return (deps.consumePasswordResetTokenTx || consumePasswordResetTokenTx)({
    tokenHash,
    passwordHash,
    totpCode,
    verifyTotpFn: (secret, code) => verifyTotpCode({ secret, code }),
    ipAddress,
  });
};
