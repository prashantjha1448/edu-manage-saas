import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { ApiError } from '../../utils/ApiError.js';
import { cacheKeys, invalidateCache } from '../../utils/cache.js';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import {
  signPlatformAccessToken,
  signPlatformMfaToken,
  signPlatformRefreshToken,
  verifyPlatformMfaToken,
  verifyPlatformRefreshToken,
} from '../../utils/jwt.js';
import { loginLockout } from '../../utils/loginLockout.js';
import {
  buildOtpAuthUri,
  generateTotpSecret,
  verifyTotpCode,
} from '../../utils/totp.js';
import {
  addSchoolAdminForPlatformTx,
  captureSchoolUsageSnapshot,
  createPlatformSchoolTx,
  createSchoolInquiry,
  findActivePlans,
  findAllOnboardedSchoolsForOwner,
  exportSchoolDataBundle,
  findErrorEvents,
  findPlatformAdminByEmail,
  findPlatformAdminById,
  findPlatformAnalyticsOverview,
  findPlatformNotifications,
  findPlatformRefreshTokenByHash,
  findSchoolAuditAndActivityLogs,
  findSchoolBillingHistory,
  findSchoolFullDetails,
  findSchoolInquiries,
  findSchoolUsageAndSnapshots,
  findSupportAccessLogs,
  findSupportSchoolReadOnlyView,
  findSupportTickets,
  insertSupportAccessLog,
  insertSupportTicket,
  patchSchoolLicenseStatus,
  provisionSchoolFromInquiryTx,
  recordSchoolPurchaseTx,
  revokeAllPlatformRefreshTokens,
  revokePlatformRefreshToken,
  savePlatformRefreshToken,
  searchPlatformEntities,
  setPlatformAdminTotpSecret,
  updatePlatformAdminLastLogin,
  updatePlatformSchoolProfileTx,
  updateSchoolAccountManager,
  updateSchoolInquiryStatus,
  updateSupportTicket,
  upsertSchoolLicense,
} from './platform.repository.js';

const BCRYPT_ROUNDS = 10;
const PLATFORM_REFRESH_TTL_MS = 12 * 60 * 60 * 1000;

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const defaultDeps = {
  findPlatformAdminByEmail,
  findPlatformAdminById,
  setPlatformAdminTotpSecret,
  updatePlatformAdminLastLogin,
  savePlatformRefreshToken,
  findPlatformRefreshTokenByHash,
  revokePlatformRefreshToken,
  revokeAllPlatformRefreshTokens,
  findActivePlans,
  createSchoolInquiry,
  findSchoolInquiries,
  updateSchoolInquiryStatus,
  provisionSchoolFromInquiryTx,
  createPlatformSchoolTx,
  addSchoolAdminForPlatformTx,
  upsertSchoolLicense,
  patchSchoolLicenseStatus,
  findAllOnboardedSchoolsForOwner,
  findSchoolUsageAndSnapshots,
  captureSchoolUsageSnapshot,
  findErrorEvents,
  findPlatformAnalyticsOverview,
  findSchoolBillingHistory,
  findSchoolAuditAndActivityLogs,
  findSchoolFullDetails,
  exportSchoolDataBundle,
  insertSupportAccessLog,
  insertSupportTicket,
  findSupportAccessLogs,
  findSupportSchoolReadOnlyView,
  findSupportTickets,
  findPlatformNotifications,
  recordSchoolPurchaseTx,
  searchPlatformEntities,
  updatePlatformSchoolProfileTx,
  updateSchoolAccountManager,
  updateSupportTicket,
  invalidateCache,
  loginLockout,
};

const issuePlatformTokens = async (
  { platformAdminId, userAgent, ipAddress },
  deps = defaultDeps
) => {
  const accessToken = signPlatformAccessToken({
    platformAdminId,
    mfaVerified: true,
  });
  const refreshToken = signPlatformRefreshToken({ platformAdminId });
  const refreshTokenHash = hashToken(refreshToken);

  await deps.savePlatformRefreshToken({
    platformAdminId,
    tokenHash: refreshTokenHash,
    expiresAt: new Date(Date.now() + PLATFORM_REFRESH_TTL_MS),
    userAgent,
    ipAddress,
  });

  return { accessToken, refreshToken };
};

export const loginPlatformAdminWithPassword = async (
  { email, password, userAgent, ipAddress },
  deps = defaultDeps
) => {
  const normalizedEmail = normalizeEmail(email);
  const lockout = deps.loginLockout || loginLockout;
  const lockoutKey = `platform:${normalizedEmail}`;
  await lockout.assertNotLocked(lockoutKey);

  const admin = await deps.findPlatformAdminByEmail(normalizedEmail);
  if (!admin || !admin.is_active || !admin.password_hash) {
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Invalid platform credentials');
  }

  const valid = await bcrypt.compare(password, admin.password_hash);
  if (!valid) {
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Invalid platform credentials');
  }

  await lockout.clearFailures(lockoutKey);

  const allowDevBypass =
    process.env.NODE_ENV !== 'production' &&
    process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS === 'true';

  if (allowDevBypass) {
    await deps.updatePlatformAdminLastLogin(admin.id);
    const { accessToken, refreshToken } = await issuePlatformTokens(
      { platformAdminId: admin.id, userAgent, ipAddress },
      deps
    );
    return {
      requires2fa: false,
      devBypass: true,
      platformAdmin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
      },
      accessToken,
      refreshToken,
    };
  }

  let setupRequired = false;
  let totpSecret = admin.totp_secret;
  if (!totpSecret) {
    setupRequired = true;
    totpSecret = generateTotpSecret();
    await deps.setPlatformAdminTotpSecret({ id: admin.id, totpSecret });
  }

  const mfaToken = signPlatformMfaToken({ platformAdminId: admin.id });

  return {
    requires2fa: true,
    setupRequired,
    mfaToken,
    ...(setupRequired &&
      process.env.NODE_ENV !== 'production' && {
        otpauthUri: buildOtpAuthUri({ secret: totpSecret, email: admin.email }),
      }),
  };
};

export const verifyPlatformAdmin2fa = async (
  { mfaToken, totpCode, userAgent, ipAddress },
  deps = defaultDeps
) => {
  const decoded = verifyPlatformMfaToken(mfaToken);
  const admin = await deps.findPlatformAdminById(decoded.platformAdminId);
  if (!admin || !admin.is_active || !admin.totp_secret) {
    throw new ApiError(401, 'Platform admin 2FA verification failed');
  }

  const ok = verifyTotpCode({ secret: admin.totp_secret, code: totpCode });
  if (!ok) {
    throw new ApiError(401, 'Invalid TOTP verification code');
  }

  await deps.updatePlatformAdminLastLogin(admin.id);
  const { accessToken, refreshToken } = await issuePlatformTokens(
    { platformAdminId: admin.id, userAgent, ipAddress },
    deps
  );

  return {
    platformAdmin: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
    },
    accessToken,
    refreshToken,
  };
};

export const refreshPlatformSession = async (
  { rawRefreshToken, userAgent, ipAddress },
  deps = defaultDeps
) => {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'Platform refresh token missing');
  }

  const decoded = verifyPlatformRefreshToken(rawRefreshToken);
  const oldHash = hashToken(rawRefreshToken);
  const stored = await deps.findPlatformRefreshTokenByHash(oldHash);

  if (!stored) {
    throw new ApiError(401, 'Invalid platform refresh token');
  }

  if (stored.revoked_at) {
    await deps.revokeAllPlatformRefreshTokens(stored.platform_admin_id);
    throw new ApiError(401, 'Platform session compromised. Please log in again.');
  }

  if (new Date(stored.expires_at) <= new Date()) {
    throw new ApiError(401, 'Platform refresh token expired');
  }

  const admin = await deps.findPlatformAdminById(decoded.platformAdminId);
  if (!admin || !admin.is_active) {
    throw new ApiError(401, 'Platform admin inactive');
  }

  const { accessToken, refreshToken } = await issuePlatformTokens(
    { platformAdminId: admin.id, userAgent, ipAddress },
    deps
  );

  await deps.revokePlatformRefreshToken(oldHash, hashToken(refreshToken));
  return { accessToken, refreshToken };
};

export const logoutPlatformAdmin = async (rawRefreshToken, deps = defaultDeps) => {
  if (!rawRefreshToken) return;
  await deps.revokePlatformRefreshToken(hashToken(rawRefreshToken));
};

export const generateInquiryReference = () => {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `INQ-${new Date().getFullYear()}-${rand}`;
};

export const submitSchoolInquiry = async (params, deps = defaultDeps) => {
  const normalizedEmail = normalizeEmail(params.contactEmail);
  const normalizedPhone = normalizePhone(params.contactPhone);
  const referenceCode = generateInquiryReference();

  return deps.createSchoolInquiry({
    ...params,
    referenceCode,
    contactEmail: normalizedEmail,
    contactPhone: normalizedPhone,
    preferredSlug: params.preferredSlug || null,
    preferredDomain: params.preferredDomain || null,
    message: params.message || null,
  });
};

export const listSchoolInquiries = async ({ status }, deps = defaultDeps) =>
  deps.findSchoolInquiries({ status });

export const markInquiryStatus = async (params, deps = defaultDeps) =>
  deps.updateSchoolInquiryStatus(params);

export const provisionSchoolFromInquiry = async (params, deps = defaultDeps) => {
  const passwordHash = await bcrypt.hash(params.adminPassword, BCRYPT_ROUNDS);
  return deps.provisionSchoolFromInquiryTx({
    inquiryId: params.inquiryId,
    schoolCode: params.schoolCode,
    slug: params.slug,
    customDomain: params.customDomain ?? null,
    adminNameOverride: params.adminName ?? null,
    adminEmailOverride: params.adminEmail ? normalizeEmail(params.adminEmail) : null,
    adminPhoneOverride: params.adminPhone ? normalizePhone(params.adminPhone) : null,
    passwordHash,
    primaryColor: params.primaryColor,
    planCode: params.planCode || 'starter',
    reviewNotes: params.reviewNotes ?? null,
    reviewerPlatformAdminId: params.reviewerPlatformAdminId,
    ipAddress: params.ipAddress,
  });
};

export const listPlans = async (deps = defaultDeps) => deps.findActivePlans();

export const createSchoolForPlatform = async (params, deps = defaultDeps) => {
  const passwordHash = await bcrypt.hash(params.adminPassword, BCRYPT_ROUNDS);
  if (params.startsAt && params.endsAt && new Date(params.endsAt) <= new Date(params.startsAt)) {
    throw new ApiError(400, 'endsAt must be after startsAt');
  }
  return deps.createPlatformSchoolTx({
    schoolName: params.schoolName.trim(),
    schoolCode: params.schoolCode.trim().toUpperCase(),
    slug: params.slug.trim().toLowerCase(),
    board: params.board,
    city: params.city,
    state: params.state,
    customDomain: params.customDomain ?? null,
    adminName: params.adminName.trim(),
    adminEmail: params.adminEmail ? normalizeEmail(params.adminEmail) : null,
    adminPhone: params.adminPhone ? normalizePhone(params.adminPhone) : null,
    passwordHash,
    planCode: params.planCode,
    startsAt: params.startsAt ?? null,
    endsAt: params.endsAt ?? null,
    platformAdminId: params.platformAdminId,
    ipAddress: params.ipAddress,
  });
};

export const createAdminForSchool = async (params, deps = defaultDeps) => {
  const passwordHash = await bcrypt.hash(params.password, BCRYPT_ROUNDS);
  return deps.addSchoolAdminForPlatformTx({
    schoolId: params.schoolId,
    name: params.name.trim(),
    email: params.email ? normalizeEmail(params.email) : null,
    phone: params.phone ? normalizePhone(params.phone) : null,
    passwordHash,
    platformAdminId: params.platformAdminId,
    ipAddress: params.ipAddress,
  });
};

export const assignOrUpdateSchoolLicense = async (params, deps = defaultDeps) => {
  if (new Date(params.endsAt) <= new Date(params.startsAt)) {
    throw new ApiError(400, 'endsAt must be after startsAt');
  }
  if (params.graceEndsAt && new Date(params.graceEndsAt) < new Date(params.endsAt)) {
    throw new ApiError(400, 'graceEndsAt must be on or after endsAt');
  }

  const updated = await deps.upsertSchoolLicense(params);
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolLicense(params.schoolId));
  return updated;
};

export const updateLicenseStatus = async (params, deps = defaultDeps) => {
  const updated = await deps.patchSchoolLicenseStatus(params);
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolLicense(params.schoolId));
  return updated;
};

export const listPlatformSchoolsSummary = async (deps = defaultDeps) =>
  deps.findAllOnboardedSchoolsForOwner();

export const getSchoolUsage = async (schoolId, deps = defaultDeps) =>
  deps.findSchoolUsageAndSnapshots(schoolId);

export const snapshotSchoolUsage = async (schoolId, deps = defaultDeps) =>
  deps.captureSchoolUsageSnapshot(schoolId, 0);

export const listPlatformErrors = async (filters, deps = defaultDeps) =>
  deps.findErrorEvents(filters);

export const getSupportSchoolView = async (
  { platformAdminId, schoolId, reason, ipAddress, userAgent },
  deps = defaultDeps
) => {
  const schoolView = await deps.findSupportSchoolReadOnlyView(schoolId);
  if (!schoolView) {
    throw new ApiError(404, 'School not found');
  }

  const log = await deps.insertSupportAccessLog({
    platformAdminId,
    schoolId,
    targetResource: 'school_overview',
    reason,
    ipAddress,
    userAgent,
  });

  return {
    readOnly: true,
    audited: true,
    auditLogId: log.id,
    school: schoolView,
  };
};

export const listSupportLogs = async (filters, deps = defaultDeps) =>
  deps.findSupportAccessLogs(filters);

export const getPlatformAnalyticsOverview = async (deps = defaultDeps) =>
  deps.findPlatformAnalyticsOverview();

export const getSchoolFullDetails = async (schoolId, deps = defaultDeps) =>
  deps.findSchoolFullDetails(schoolId);

export const assignSchoolAccountManager = async (params, deps = defaultDeps) =>
  deps.updateSchoolAccountManager({
    schoolId: params.schoolId,
    accountManagerAdminId: params.accountManagerAdminId ?? null,
    accountManagerName: params.accountManagerName.trim(),
    accountManagerEmail: params.accountManagerEmail
      ? normalizeEmail(params.accountManagerEmail)
      : null,
    accountManagerPhone: params.accountManagerPhone
      ? normalizePhone(params.accountManagerPhone)
      : null,
    platformAdminId: params.platformAdminId ?? null,
    ipAddress: params.ipAddress ?? null,
  });

export const updateSchoolProfileForPlatform = async (params, deps = defaultDeps) =>
  deps.updatePlatformSchoolProfileTx({
    ...params,
    name: params.name ? params.name.trim() : undefined,
    email: params.email ? normalizeEmail(params.email) : params.email,
    phone: params.phone ? normalizePhone(params.phone) : params.phone,
    slug: params.slug ? params.slug.trim().toLowerCase() : undefined,
    customDomain:
      params.customDomain === null
        ? null
        : params.customDomain
          ? params.customDomain.trim().toLowerCase()
          : undefined,
  });

export const getSchoolAuditAndActivityLogs = async (schoolId, deps = defaultDeps) =>
  deps.findSchoolAuditAndActivityLogs(schoolId);

export const exportSchoolDataForPlatform = async (schoolId, deps = defaultDeps) =>
  deps.exportSchoolDataBundle(schoolId);

const generateInvoiceNumber = () => {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `INV-${new Date().getFullYear()}-${rand}`;
};

const generateTicketCode = () => {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TKT-${new Date().getFullYear()}-${rand}`;
};

export const recordSchoolPurchase = async (params, deps = defaultDeps) => {
  if (
    params.billingPeriodStart &&
    params.billingPeriodEnd &&
    new Date(params.billingPeriodEnd) < new Date(params.billingPeriodStart)
  ) {
    throw new ApiError(400, 'billingPeriodEnd must be on or after billingPeriodStart');
  }

  const purchase = await deps.recordSchoolPurchaseTx({
    ...params,
    invoiceNumber: params.invoiceNumber?.trim() || generateInvoiceNumber(),
  });
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolLicense(params.schoolId));
  return purchase;
};

export const listSchoolPurchases = async (filters, deps = defaultDeps) =>
  deps.findSchoolBillingHistory(filters);

export const createSupportTicket = async (params, deps = defaultDeps) =>
  deps.insertSupportTicket({
    ...params,
    ticketCode: generateTicketCode(),
  });

export const listSupportTickets = async (filters, deps = defaultDeps) =>
  deps.findSupportTickets(filters);

export const modifySupportTicket = async (params, deps = defaultDeps) =>
  deps.updateSupportTicket(params);

export const searchPlatform = async (params, deps = defaultDeps) =>
  deps.searchPlatformEntities(params);

export const listPlatformNotifications = async (deps = defaultDeps) =>
  deps.findPlatformNotifications();
