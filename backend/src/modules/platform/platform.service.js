import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { ApiError } from '../../utils/ApiError.js';
import { cacheKeys, invalidateCache } from '../../utils/cache.js';
import {
  assertAllowedPrivateDocument,
  createPrivateDocumentUploadSignature,
  createShortLivedPrivateDocumentUrl,
  resolveLocalPrivateDocumentPath,
  saveLocalPrivateDocumentBuffer,
  verifyLocalPrivateDocumentToken,
} from '../../utils/cloudinary.js';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import { logger } from '../../utils/logger.js';
import {
  sendAdminInviteEmail,
  sendRenewalReminderEmail,
} from '../../utils/mailer.js';
import {
  consumeVerifiedOtp,
  issueOtp,
  verifyOtpBeforeConsume,
} from '../otp/otp.service.js';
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
  generateTotpCode,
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
import {
  completeVerifiedApplicationStep3Tx,
  createOnboardingApplicationTx,
  createPrivateDocumentRecordTx,
  findActivePlatformAdminsList,
  findOnboardingApplicationDetails,
  findPrivateDocumentWithKeyById,
  reviewPrivateDocumentTx,
  transitionApplicationVerificationStatusTx,
  updateOnboardingApplicationTx,
  updateVerificationCheckTx,
} from './platform.onboarding.repository.js';
import {
  createSubscriptionPlanTx,
  dispatchDueRenewalRemindersTx,
  findCentralModuleRegistry,
  findConfigurablePlans,
  findRenewalRemindersOverview,
  findSchoolLicenseHistory,
  performLicenseLifecycleActionTx,
  setSchoolModuleOverrideTx,
  updateSubscriptionPlanTx,
  upsertModuleRegistryEntryTx,
} from './platform.licensing.repository.js';
import { getPermissionsForPlatformRole } from '../../middlewares/platformAuth.middleware.js';
import {
  findSchoolAdminGovernanceOverview,
  issueSchoolAdminInviteTx,
  recoverSchoolAdmin2faTx,
  revokeSchoolAdminInviteTx,
  transferPrimaryAdminTx,
} from './platform.invitations.repository.js';
import {
  addSupportTicketMessageTx,
  createPlatformAnnouncementTx,
  createPlatformStaffTx,
  getBillingInvoiceDetails,
  getPlatformSettings,
  getSecurityAuditOverview,
  issueBillingRefundTx,
  listPlatformAnnouncements,
  listPlatformStaff,
  listSupportTicketMessages,
  resetPlatformStaff2faTx,
  updatePlatformAnnouncementTx,
  updatePlatformSettingsTx,
  updatePlatformStaffTx,
} from './platform.system.repository.js';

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
  upsertSchoolLicense,
  findActivePlatformAdminsList,
  createOnboardingApplicationTx,
  findOnboardingApplicationDetails,
  updateOnboardingApplicationTx,
  updateVerificationCheckTx,
  transitionApplicationVerificationStatusTx,
  createPrivateDocumentRecordTx,
  findPrivateDocumentWithKeyById,
  reviewPrivateDocumentTx,
  completeVerifiedApplicationStep3Tx,
  findConfigurablePlans,
  createSubscriptionPlanTx,
  updateSubscriptionPlanTx,
  findCentralModuleRegistry,
  upsertModuleRegistryEntryTx,
  setSchoolModuleOverrideTx,
  performLicenseLifecycleActionTx,
  findSchoolLicenseHistory,
  findRenewalRemindersOverview,
  dispatchDueRenewalRemindersTx,
  findSchoolAdminGovernanceOverview,
  issueSchoolAdminInviteTx,
  revokeSchoolAdminInviteTx,
  transferPrimaryAdminTx,
  recoverSchoolAdmin2faTx,
  listPlatformStaff,
  createPlatformStaffTx,
  updatePlatformStaffTx,
  resetPlatformStaff2faTx,
  getBillingInvoiceDetails,
  issueBillingRefundTx,
  listSupportTicketMessages,
  addSupportTicketMessageTx,
  listPlatformAnnouncements,
  createPlatformAnnouncementTx,
  updatePlatformAnnouncementTx,
  getSecurityAuditOverview,
  getPlatformSettings,
  updatePlatformSettingsTx,
  issueOtp,
  verifyOtpBeforeConsume,
  consumeVerifiedOtp,
  sendAdminInviteEmail,
  sendRenewalReminderEmail,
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
        role: admin.role || 'owner',
        permissions: getPermissionsForPlatformRole(admin.role || 'owner'),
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
    ...(process.env.NODE_ENV !== 'production' && {
      devTotpCode: generateTotpCode(totpSecret),
      ...(setupRequired && {
        otpauthUri: buildOtpAuthUri({ secret: totpSecret, email: admin.email }),
      }),
    }),
  };
};

const maskPlatformEmail = (email) => {
  const str = String(email || '').trim();
  const [local, domain] = str.split('@');
  if (!domain) return '***';
  return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
};

export const requestPlatformEmailOtp = async ({ mfaToken }, deps = defaultDeps) => {
  const decoded = verifyPlatformMfaToken(mfaToken);
  const admin = await deps.findPlatformAdminById(decoded.platformAdminId);
  if (!admin || !admin.is_active || !admin.email) {
    throw new ApiError(401, 'Platform admin account not eligible for email OTP');
  }

  const otpResult = await (deps.issueOtp || issueOtp)({
    identifier: admin.email,
    purpose: 'platform_login_2fa',
    recipientName: admin.name,
    deliveryEmail: admin.email,
  });

  return {
    sent: true,
    maskedEmail: maskPlatformEmail(admin.email),
    expiresInSeconds: otpResult.expiresInSeconds,
    emailDelivery: otpResult.emailDelivery,
    ...(otpResult.devOtp && { devOtp: otpResult.devOtp }),
  };
};

export const verifyPlatformAdmin2fa = async (
  { mfaToken, totpCode, emailOtp, userAgent, ipAddress },
  deps = defaultDeps
) => {
  const decoded = verifyPlatformMfaToken(mfaToken);
  const lockout = deps.loginLockout || loginLockout;
  const lockoutKey = `mfa:platform:${decoded.platformAdminId}`;
  await lockout.assertNotLocked(lockoutKey);

  const admin = await deps.findPlatformAdminById(decoded.platformAdminId);
  if (!admin || !admin.is_active) {
    await lockout.recordFailure(lockoutKey);
    throw new ApiError(401, 'Platform admin 2FA verification failed');
  }

  if (emailOtp) {
    try {
      const otpId = await (deps.verifyOtpBeforeConsume || verifyOtpBeforeConsume)({
        identifier: admin.email,
        purpose: 'platform_login_2fa',
        otp: emailOtp,
      });
      await (deps.consumeVerifiedOtp || consumeVerifiedOtp)(otpId);
    } catch (err) {
      await lockout.recordFailure(lockoutKey);
      throw err;
    }
  } else {
    if (!admin.totp_secret || !verifyTotpCode({ secret: admin.totp_secret, code: totpCode })) {
      await lockout.recordFailure(lockoutKey);
      throw new ApiError(401, 'Invalid TOTP verification code');
    }
  }
  await lockout.clearFailures(lockoutKey);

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
      role: admin.role || 'owner',
      permissions: getPermissionsForPlatformRole(admin.role || 'owner'),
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

export const listSchoolInquiries = async (filters, deps = defaultDeps) =>
  deps.findSchoolInquiries(filters);

export const markInquiryStatus = async (params, deps = defaultDeps) =>
  deps.updateSchoolInquiryStatus(params);

const dispatchInviteEmailSafely = async (result, deps = defaultDeps) => {
  if (!result?.inviteToken || !result?.invitation?.email) {
    return result;
  }
  const webBase = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/$/, '');
  const inviteUrl = `${webBase}/admin-invite/${result.inviteToken}`;
  try {
    const emailDelivery = await (deps.sendAdminInviteEmail || sendAdminInviteEmail)({
      to: result.invitation.email,
      adminName: result.invitation.name || 'School Administrator',
      schoolName: result.school?.name || 'School',
      schoolCode: result.school?.code || '',
      inviteUrl,
      expiresHours: 48,
    });
    return { ...result, emailDelivery };
  } catch (err) {
    logger.warn('[Platform] Admin invite email delivery failed', {
      schoolId: result.school?.id,
      error: err.message,
    });
    return { ...result, emailDelivery: { sent: false, error: err.message } };
  }
};

export const provisionSchoolFromInquiry = async (params, deps = defaultDeps) => {
  const result = await deps.provisionSchoolFromInquiryTx({
    inquiryId: params.inquiryId,
    schoolCode: params.schoolCode,
    slug: params.slug,
    customDomain: params.customDomain ?? null,
    adminNameOverride: params.adminName ?? null,
    adminEmailOverride: params.adminEmail ? normalizeEmail(params.adminEmail) : null,
    adminPhoneOverride: params.adminPhone ? normalizePhone(params.adminPhone) : null,
    adminDesignation: params.adminDesignation || 'Principal / School Admin',
    primaryColor: params.primaryColor,
    planCode: params.planCode || 'starter',
    reviewNotes: params.reviewNotes ?? null,
    reviewerPlatformAdminId: params.reviewerPlatformAdminId,
    ipAddress: params.ipAddress,
  });
  return dispatchInviteEmailSafely(result, deps);
};

export const listPlans = async (deps = defaultDeps) => deps.findActivePlans();

export const createSchoolForPlatform = async (params, deps = defaultDeps) => {
  if (params.startsAt && params.endsAt && new Date(params.endsAt) <= new Date(params.startsAt)) {
    throw new ApiError(400, 'endsAt must be after startsAt');
  }
  const result = await deps.createPlatformSchoolTx({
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
    adminDesignation: params.adminDesignation || 'Principal / School Admin',
    planCode: params.planCode,
    startsAt: params.startsAt ?? null,
    endsAt: params.endsAt ?? null,
    platformAdminId: params.platformAdminId,
    ipAddress: params.ipAddress,
  });
  return dispatchInviteEmailSafely(result, deps);
};

export const createAdminForSchool = async (params, deps = defaultDeps) => {
  const result = await deps.issueSchoolAdminInviteTx({
    schoolId: params.schoolId,
    name: params.name.trim(),
    email: normalizeEmail(params.email),
    phone: params.phone ? normalizePhone(params.phone) : null,
    designation: params.designation || 'School Administrator',
    isPrimaryAdmin: Boolean(params.isPrimaryAdmin),
    platformAdminId: params.platformAdminId,
    ipAddress: params.ipAddress,
  });
  return dispatchInviteEmailSafely(result, deps);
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

export const listPlatformAdmins = async (deps = defaultDeps) =>
  deps.findActivePlatformAdminsList();

const autoSlug = (schoolCodeOrName) =>
  String(schoolCodeOrName || 'school')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || `school-${Date.now()}`;

export const createOnboardingApplication = async (params, deps = defaultDeps) =>
  deps.createOnboardingApplicationTx({
    ...params,
    referenceCode: generateInquiryReference(),
    slug: params.slug ? params.slug.toLowerCase() : autoSlug(params.schoolCode || params.schoolName),
    contactEmail: normalizeEmail(params.contactEmail),
    contactPhone: normalizePhone(params.contactPhone),
    secondaryContactEmail: params.secondaryContactEmail
      ? normalizeEmail(params.secondaryContactEmail)
      : null,
    secondaryContactPhone: params.secondaryContactPhone
      ? normalizePhone(params.secondaryContactPhone)
      : null,
  });

export const getOnboardingApplicationDetails = async (inquiryId, deps = defaultDeps) =>
  deps.findOnboardingApplicationDetails(inquiryId);

export const updateOnboardingApplication = async (
  { inquiryId, updates, platformAdminId, ipAddress },
  deps = defaultDeps
) => {
  const normalized = { ...updates };
  if (normalized.contactEmail) normalized.contactEmail = normalizeEmail(normalized.contactEmail);
  if (normalized.contactPhone) normalized.contactPhone = normalizePhone(normalized.contactPhone);
  if (normalized.secondaryContactEmail) {
    normalized.secondaryContactEmail = normalizeEmail(normalized.secondaryContactEmail);
  }
  if (normalized.secondaryContactPhone) {
    normalized.secondaryContactPhone = normalizePhone(normalized.secondaryContactPhone);
  }
  if (normalized.authorizedPersonEmail) {
    normalized.authorizedPersonEmail = normalizeEmail(normalized.authorizedPersonEmail);
  }
  if (normalized.authorizedPersonPhone) {
    normalized.authorizedPersonPhone = normalizePhone(normalized.authorizedPersonPhone);
  }
  if (normalized.billingContactEmail) {
    normalized.billingContactEmail = normalizeEmail(normalized.billingContactEmail);
  }
  if (normalized.billingContactPhone) {
    normalized.billingContactPhone = normalizePhone(normalized.billingContactPhone);
  }

  return deps.updateOnboardingApplicationTx({
    inquiryId,
    updates: normalized,
    platformAdminId,
    ipAddress,
  });
};

export const updateVerificationCheck = async (params, deps = defaultDeps) =>
  deps.updateVerificationCheckTx(params);

export const transitionVerificationStatus = async (params, deps = defaultDeps) =>
  deps.transitionApplicationVerificationStatusTx(params);

export const createPrivateDocumentSignature = async ({ inquiryId, schoolId, documentType }) => {
  const scopeType = inquiryId ? 'application' : 'school';
  const scopeId = inquiryId || schoolId;
  return createPrivateDocumentUploadSignature({ scopeType, scopeId, documentType });
};

export const uploadLocalPrivateDocument = async (
  {
    inquiryId = null,
    schoolId = null,
    documentType,
    originalFilename,
    mimeType,
    buffer,
    uploadedByAdminId,
    ipAddress = null,
  },
  deps = defaultDeps
) => {
  const scopeType = inquiryId ? 'application' : 'school';
  const scopeId = inquiryId || schoolId;
  const saved = await saveLocalPrivateDocumentBuffer({
    scopeType,
    scopeId,
    documentType,
    originalFilename,
    mimeType,
    buffer,
  });
  return deps.createPrivateDocumentRecordTx({
    inquiryId,
    schoolId,
    documentType,
    storageProvider: saved.storageProvider,
    storageKey: saved.storageKey,
    resourceType: saved.resourceType,
    originalFilename,
    mimeType,
    fileSizeBytes: saved.fileSizeBytes,
    uploadedByAdminId,
    ipAddress,
  });
};

export const registerPrivateDocument = async (
  {
    inquiryId = null,
    schoolId = null,
    documentType,
    storageKey,
    resourceType,
    originalFilename,
    mimeType,
    fileSizeBytes,
    uploadedByAdminId,
    ipAddress = null,
  },
  deps = defaultDeps
) => {
  assertAllowedPrivateDocument({ documentType, originalFilename });
  if (/^https?:\/\//i.test(String(storageKey || ''))) {
    throw new ApiError(400, 'Public document URLs are prohibited; store private asset key only');
  }
  return deps.createPrivateDocumentRecordTx({
    inquiryId,
    schoolId,
    documentType,
    storageProvider: 'cloudinary_private',
    storageKey,
    resourceType,
    originalFilename,
    mimeType,
    fileSizeBytes,
    uploadedByAdminId,
    ipAddress,
  });
};

export const reviewPrivateDocument = async (params, deps = defaultDeps) =>
  deps.reviewPrivateDocumentTx(params);

export const getPrivateDocumentSignedUrl = async (documentId, deps = defaultDeps) => {
  const doc = await deps.findPrivateDocumentWithKeyById(documentId);
  return createShortLivedPrivateDocumentUrl({
    documentId: doc.id,
    storageProvider: doc.storage_provider,
    storageKey: doc.storage_key,
    resourceType: doc.resource_type,
  });
};

export const resolvePrivateDocumentDownload = async (
  { documentId, exp, sig },
  deps = defaultDeps
) => {
  const doc = await deps.findPrivateDocumentWithKeyById(documentId);
  if (doc.storage_provider !== 'local_private') {
    throw new ApiError(400, 'Direct file stream only applies to local private documents');
  }
  const valid = verifyLocalPrivateDocumentToken({
    documentId: doc.id,
    storageKey: doc.storage_key,
    expiresAtUnix: exp,
    signature: sig,
  });
  if (!valid) {
    throw new ApiError(401, 'Signed document URL is invalid or expired');
  }
  return {
    filePath: resolveLocalPrivateDocumentPath(doc.storage_key),
    mimeType: doc.mime_type,
    originalFilename: doc.original_filename,
  };
};

export const completeVerifiedApplication = async (params, deps = defaultDeps) => {
  if (params.startsAt && params.endsAt && new Date(params.endsAt) <= new Date(params.startsAt)) {
    throw new ApiError(400, 'endsAt must be after startsAt');
  }
  const result = await deps.completeVerifiedApplicationStep3Tx({
    ...params,
    adminEmail: normalizeEmail(params.adminEmail),
    adminPhone: params.adminPhone ? normalizePhone(params.adminPhone) : null,
  });
  return dispatchInviteEmailSafely(result, deps);
};

export const listConfigurablePlans = async (deps = defaultDeps) =>
  deps.findConfigurablePlans();

export const createSubscriptionPlan = async (params, deps = defaultDeps) =>
  deps.createSubscriptionPlanTx(params);

export const updateSubscriptionPlan = async (params, deps = defaultDeps) =>
  deps.updateSubscriptionPlanTx(params);

export const listCentralModules = async (deps = defaultDeps) =>
  deps.findCentralModuleRegistry();

export const saveCentralModule = async (params, deps = defaultDeps) =>
  deps.upsertModuleRegistryEntryTx(params);

export const overrideSchoolModule = async (params, deps = defaultDeps) => {
  const updated = await deps.setSchoolModuleOverrideTx(params);
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolLicense(params.schoolId));
  return updated;
};

export const applyLicenseLifecycleAction = async (params, deps = defaultDeps) => {
  const updated = await deps.performLicenseLifecycleActionTx(params);
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolLicense(params.schoolId));
  return updated;
};

export const getSchoolLicenseHistory = async (schoolId, deps = defaultDeps) =>
  deps.findSchoolLicenseHistory(schoolId);

export const getRenewalRemindersOverview = async (deps = defaultDeps) =>
  deps.findRenewalRemindersOverview();

export const dispatchRenewalReminders = async (params, deps = defaultDeps) => {
  const result = await deps.dispatchDueRenewalRemindersTx(params);
  const sendReminderFn = deps.sendRenewalReminderEmail || sendRenewalReminderEmail;
  if (Array.isArray(result?.dispatched) && result.dispatched.length > 0) {
    await Promise.allSettled(
      result.dispatched
        .filter((r) => r.recipient_email && String(r.recipient_email).includes('@'))
        .map((r) =>
          sendReminderFn({
            to: r.recipient_email,
            schoolName: r.school_name || `School #${r.school_id}`,
            schoolCode: r.school_code || '',
            licenseEndsAt: r.license_ends_at,
            windowDays: r.reminder_window_days,
          })
        )
    );
  }
  return result;
};

export const getSchoolAdminGovernance = async (schoolId, deps = defaultDeps) =>
  deps.findSchoolAdminGovernanceOverview(schoolId);

export const revokeSchoolAdminInvite = async (params, deps = defaultDeps) =>
  deps.revokeSchoolAdminInviteTx(params);

export const transferPrimaryAdmin = async (params, deps = defaultDeps) =>
  deps.transferPrimaryAdminTx(params);

export const recoverSchoolAdmin2fa = async (params, deps = defaultDeps) =>
  deps.recoverSchoolAdmin2faTx(params);

export const listPlatformStaffDirectory = async (deps = defaultDeps) =>
  deps.listPlatformStaff();

export const createPlatformStaffMember = async (
  { name, email, password, role, createdByAdminId, ipAddress },
  deps = defaultDeps
) => {
  const passwordHash = await bcrypt.hash(password, 10);
  return deps.createPlatformStaffTx({
    name,
    email: normalizeEmail(email),
    passwordHash,
    role,
    createdByAdminId,
    ipAddress,
  });
};

export const updatePlatformStaffMember = async (params, deps = defaultDeps) =>
  deps.updatePlatformStaffTx(params);

export const resetPlatformStaff2fa = async (params, deps = defaultDeps) =>
  deps.resetPlatformStaff2faTx(params);

export const getPurchaseGstInvoice = async (purchaseId, deps = defaultDeps) =>
  deps.getBillingInvoiceDetails(purchaseId);

export const issuePurchaseRefund = async (params, deps = defaultDeps) =>
  deps.issueBillingRefundTx(params);

export const listTicketMessagesForPlatform = async (ticketId, deps = defaultDeps) =>
  deps.listSupportTicketMessages(ticketId, { includeInternal: true });

export const addTicketMessageForPlatform = async (params, deps = defaultDeps) =>
  deps.addSupportTicketMessageTx({
    ...params,
    senderType: 'platform_admin',
  });

export const listTicketMessagesForSchool = async (
  { ticketId, schoolId },
  deps = defaultDeps
) => {
  const data = await deps.listSupportTicketMessages(ticketId, { includeInternal: false });
  if (Number(data.ticket.school_id) !== Number(schoolId)) {
    throw new ApiError(403, 'Ticket does not belong to this school');
  }
  return data;
};

export const addTicketMessageForSchool = async (params, deps = defaultDeps) =>
  deps.addSupportTicketMessageTx({
    ...params,
    senderType: 'school_user',
    isInternalNote: false,
  });

export const listAnnouncementsForPlatform = async (deps = defaultDeps) =>
  deps.listPlatformAnnouncements();

export const listAnnouncementsForSchool = async (schoolId, deps = defaultDeps) =>
  deps.listPlatformAnnouncements({ onlyActiveForSchoolId: schoolId });

export const createAnnouncementForPlatform = async (params, deps = defaultDeps) => {
  if (params.endsAt && params.startsAt && new Date(params.endsAt) <= new Date(params.startsAt)) {
    throw new ApiError(400, 'Announcement endsAt must be after startsAt');
  }
  return deps.createPlatformAnnouncementTx(params);
};

export const updateAnnouncementForPlatform = async (params, deps = defaultDeps) =>
  deps.updatePlatformAnnouncementTx(params);

export const getPlatformSecurityOverview = async (filters, deps = defaultDeps) =>
  deps.getSecurityAuditOverview(filters);

export const getSystemSettings = async (deps = defaultDeps) =>
  deps.getPlatformSettings();

export const saveSystemSettings = async (params, deps = defaultDeps) =>
  deps.updatePlatformSettingsTx(params);
