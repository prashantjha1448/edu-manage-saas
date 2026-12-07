import fs from 'fs';
import {
  adminUserParamSchema,
  announcementParamSchema,
  applicationCheckParamSchema,
  completeApplicationSchema,
  createAnnouncementSchema,
  createApplicationSchema,
  createInquirySchema,
  createPlanSchema,
  createPlatformSchoolSchema,
  createPlatformStaffSchema,
  createSchoolAdminSchema,
  createTicketSchema,
  documentFileQuerySchema,
  documentParamSchema,
  documentUploadQuerySchema,
  documentUploadSignatureSchema,
  globalSearchQuerySchema,
  inquiryParamSchema,
  inviteParamSchema,
  issueRefundSchema,
  licenseLifecycleSchema,
  listErrorsQuerySchema,
  listInquiriesQuerySchema,
  listPurchasesQuerySchema,
  listTicketsQuerySchema,
  planParamSchema,
  platformEmailOtpSchema,
  platformLoginSchema,
  platformVerify2faSchema,
  provisionInquirySchema,
  purchaseParamSchema,
  recordPurchaseSchema,
  recoverAdmin2faSchema,
  registerPrivateDocumentSchema,
  resetStaff2faSchema,
  reviewDocumentSchema,
  revokeInviteSchema,
  schoolCheckParamSchema,
  schoolModuleOverrideSchema,
  schoolModuleParamSchema,
  schoolParamSchema,
  securityAuditQuerySchema,
  staffParamSchema,
  supportViewQuerySchema,
  ticketMessageSchema,
  ticketParamSchema,
  transferPrimaryAdminSchema,
  updateAccountManagerSchema,
  updateAnnouncementSchema,
  updateApplicationSchema,
  updateInquiryStatusSchema,
  updateLicenseStatusSchema,
  updatePlanSchema,
  updatePlatformSchoolSchema,
  updatePlatformSettingsSchema,
  updatePlatformStaffSchema,
  updateTicketSchema,
  updateVerificationCheckSchema,
  updateVerificationStatusSchema,
  upsertLicenseSchema,
  upsertModuleSchema,
} from './platform.schema.js';
import {
  addTicketMessageForPlatform,
  applyLicenseLifecycleAction,
  assignOrUpdateSchoolLicense,
  assignSchoolAccountManager,
  completeVerifiedApplication,
  createAdminForSchool,
  createAnnouncementForPlatform,
  createOnboardingApplication,
  createPlatformStaffMember,
  createPrivateDocumentSignature,
  createSchoolForPlatform,
  createSubscriptionPlan,
  createSupportTicket,
  dispatchRenewalReminders,
  exportSchoolDataForPlatform,
  getOnboardingApplicationDetails,
  getPlatformAnalyticsOverview,
  getPlatformSecurityOverview,
  getPrivateDocumentSignedUrl,
  getPurchaseGstInvoice,
  getRenewalRemindersOverview,
  getSchoolAdminGovernance,
  getSchoolAuditAndActivityLogs,
  getSchoolFullDetails,
  getSchoolLicenseHistory,
  getSchoolUsage,
  getSupportSchoolView,
  getSystemSettings,
  issuePurchaseRefund,
  listAnnouncementsForPlatform,
  listCentralModules,
  listConfigurablePlans,
  listPlatformAdmins,
  listPlatformErrors,
  listPlatformNotifications,
  listPlatformSchoolsSummary,
  listPlatformStaffDirectory,
  listSchoolInquiries,
  listSchoolPurchases,
  listSupportLogs,
  listSupportTickets,
  listTicketMessagesForPlatform,
  loginPlatformAdminWithPassword,
  logoutPlatformAdmin,
  markInquiryStatus,
  modifySupportTicket,
  overrideSchoolModule,
  provisionSchoolFromInquiry,
  recordSchoolPurchase,
  recoverSchoolAdmin2fa,
  refreshPlatformSession,
  registerPrivateDocument,
  requestPlatformEmailOtp,
  resetPlatformStaff2fa,
  resolvePrivateDocumentDownload,
  reviewPrivateDocument,
  revokeSchoolAdminInvite,
  saveCentralModule,
  saveSystemSettings,
  searchPlatform,
  snapshotSchoolUsage,
  submitSchoolInquiry,
  transferPrimaryAdmin,
  transitionVerificationStatus,
  updateAnnouncementForPlatform,
  updateLicenseStatus,
  updateOnboardingApplication,
  updatePlatformStaffMember,
  updateSchoolProfileForPlatform,
  updateSubscriptionPlan,
  updateVerificationCheck,
  uploadLocalPrivateDocument,
  verifyPlatformAdmin2fa,
} from './platform.service.js';

const PLATFORM_REFRESH_COOKIE = 'platformRefreshToken';

const getPlatformCookieOptions = (withMaxAge = false) => {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite = process.env.COOKIE_SAME_SITE || (isProd ? 'none' : 'lax');
  return {
    httpOnly: true,
    sameSite,
    secure: isProd || sameSite === 'none',
    path: '/api/v1/platform/auth',
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
    ...(withMaxAge && { maxAge: 12 * 60 * 60 * 1000 }),
  };
};

export const platformLogin = async (req, res) => {
  const body = platformLoginSchema.parse(req.body);
  const result = await loginPlatformAdminWithPassword({
    ...body,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });

  if (result.requires2fa === false && result.refreshToken && result.accessToken) {
    res.cookie(PLATFORM_REFRESH_COOKIE, result.refreshToken, getPlatformCookieOptions(true));
    return res.status(200).json({
      success: true,
      data: {
        requires2fa: false,
        devBypass: true,
        platformAdmin: result.platformAdmin,
        accessToken: result.accessToken,
      },
    });
  }

  return res.status(200).json({ success: true, data: result });
};

export const postPlatformEmailOtp = async (req, res) => {
  const body = platformEmailOtpSchema.parse(req.body);
  const data = await requestPlatformEmailOtp(body);
  res.status(200).json({ success: true, data });
};

export const platformVerify2fa = async (req, res) => {
  const body = platformVerify2faSchema.parse(req.body);
  const result = await verifyPlatformAdmin2fa({
    ...body,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });

  res.cookie(PLATFORM_REFRESH_COOKIE, result.refreshToken, getPlatformCookieOptions(true));
  res.status(200).json({
    success: true,
    data: {
      platformAdmin: result.platformAdmin,
      accessToken: result.accessToken,
    },
  });
};

export const platformRefresh = async (req, res) => {
  const rawRefreshToken = req.cookies?.[PLATFORM_REFRESH_COOKIE];
  const { accessToken, refreshToken } = await refreshPlatformSession({
    rawRefreshToken,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });

  res.cookie(PLATFORM_REFRESH_COOKIE, refreshToken, getPlatformCookieOptions(true));
  res.status(200).json({ success: true, data: { accessToken } });
};

export const platformLogout = async (req, res) => {
  const rawRefreshToken = req.cookies?.[PLATFORM_REFRESH_COOKIE];
  await logoutPlatformAdmin(rawRefreshToken);
  res.clearCookie(PLATFORM_REFRESH_COOKIE, getPlatformCookieOptions(false));
  res.status(200).json({ success: true, message: 'Platform admin logged out' });
};

export const platformMe = async (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      id: req.platformAdmin.id,
      name: req.platformAdmin.name,
      email: req.platformAdmin.email,
      role: req.platformAdmin.role || 'owner',
      permissions: req.platformAdmin.permissions || ['*'],
      lastLoginAt: req.platformAdmin.last_login_at,
    },
  });
};

export const createInquiry = async (req, res) => {
  const body = createInquirySchema.parse(req.body);
  const data = await submitSchoolInquiry(body);
  res.status(201).json({
    success: true,
    message:
      'Thank you! Our team will contact your school shortly to verify details and generate your school ID & admin credentials.',
    data,
  });
};

export const getInquiries = async (req, res) => {
  const query = listInquiriesQuerySchema.parse(req.query);
  const data = await listSchoolInquiries(query);
  res.status(200).json({ success: true, data });
};

export const patchInquiryStatus = async (req, res) => {
  const { inquiryId } = inquiryParamSchema.parse(req.params);
  const body = updateInquiryStatusSchema.parse(req.body);
  const data = await markInquiryStatus({
    inquiryId,
    ...body,
    reviewerPlatformAdminId: req.platformAdmin.id,
  });
  res.status(200).json({ success: true, data });
};

export const provisionInquiry = async (req, res) => {
  const { inquiryId } = inquiryParamSchema.parse(req.params);
  const body = provisionInquirySchema.parse(req.body);
  const data = await provisionSchoolFromInquiry({
    inquiryId,
    ...body,
    reviewerPlatformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({
    success: true,
    message: 'School tenant provisioned, Admin access granted, and license issued.',
    data,
  });
};

export const getPlans = async (_req, res) => {
  const data = await listConfigurablePlans();
  res.status(200).json({ success: true, data });
};

export const postPlan = async (req, res) => {
  const body = createPlanSchema.parse(req.body);
  const data = await createSubscriptionPlan({
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const patchPlan = async (req, res) => {
  const { planId } = planParamSchema.parse(req.params);
  const body = updatePlanSchema.parse(req.body);
  const data = await updateSubscriptionPlan({
    planId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getCentralModules = async (_req, res) => {
  const data = await listCentralModules();
  res.status(200).json({ success: true, data });
};

export const putCentralModule = async (req, res) => {
  const body = upsertModuleSchema.parse(req.body);
  const data = await saveCentralModule({
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const patchSchoolModuleOverride = async (req, res) => {
  const { schoolId, moduleCode } = schoolModuleParamSchema.parse(req.params);
  const body = schoolModuleOverrideSchema.parse(req.body);
  const data = await overrideSchoolModule({
    schoolId,
    moduleCode,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const postSchoolLicenseLifecycle = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = licenseLifecycleSchema.parse(req.body);
  const data = await applyLicenseLifecycleAction({
    schoolId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getLicenseHistory = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await getSchoolLicenseHistory(schoolId);
  res.status(200).json({ success: true, data });
};

export const getRenewalReminders = async (_req, res) => {
  const data = await getRenewalRemindersOverview();
  res.status(200).json({ success: true, data });
};

export const postDispatchRenewalReminders = async (req, res) => {
  const data = await dispatchRenewalReminders({
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const postPlatformSchool = async (req, res) => {
  const body = createPlatformSchoolSchema.parse(req.body);
  const data = await createSchoolForPlatform({
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const postSchoolAdmin = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createSchoolAdminSchema.parse(req.body);
  const data = await createAdminForSchool({
    schoolId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const getSchoolGovernance = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await getSchoolAdminGovernance(schoolId);
  res.status(200).json({ success: true, data });
};

export const deleteSchoolAdminInvite = async (req, res) => {
  const { schoolId, invitationId } = inviteParamSchema.parse(req.params);
  const body = revokeInviteSchema.parse(req.body || {});
  const data = await revokeSchoolAdminInvite({
    schoolId,
    invitationId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const postTransferPrimaryAdmin = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = transferPrimaryAdminSchema.parse(req.body);
  const data = await transferPrimaryAdmin({
    schoolId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const postRecoverAdmin2fa = async (req, res) => {
  const { schoolId, userId } = adminUserParamSchema.parse(req.params);
  const body = recoverAdmin2faSchema.parse(req.body);
  const data = await recoverSchoolAdmin2fa({
    schoolId,
    userId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getPlatformSchools = async (_req, res) => {
  const data = await listPlatformSchoolsSummary();
  res.status(200).json({ success: true, data });
};

export const putSchoolLicense = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = upsertLicenseSchema.parse(req.body);
  const data = await assignOrUpdateSchoolLicense({
    schoolId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const patchLicenseStatus = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = updateLicenseStatusSchema.parse(req.body);
  const data = await updateLicenseStatus({
    schoolId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getUsage = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await getSchoolUsage(schoolId);
  res.status(200).json({ success: true, data });
};

export const postUsageSnapshot = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await snapshotSchoolUsage(schoolId);
  res.status(201).json({ success: true, data });
};

export const getErrorEvents = async (req, res) => {
  const query = listErrorsQuerySchema.parse(req.query);
  const data = await listPlatformErrors(query);
  res.status(200).json({ success: true, data });
};

export const getAuditedSupportView = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { reason } = supportViewQuerySchema.parse(req.query);
  const data = await getSupportSchoolView({
    platformAdminId: req.platformAdmin.id,
    schoolId,
    reason,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  res.status(200).json({ success: true, data });
};

export const getSupportAccessLogs = async (req, res) => {
  const rawSchoolId = req.query.schoolId;
  const schoolId = rawSchoolId ? schoolParamSchema.parse({ schoolId: rawSchoolId }).schoolId : null;
  const data = await listSupportLogs({ schoolId });
  res.status(200).json({ success: true, data });
};

export const getAnalyticsOverview = async (_req, res) => {
  const data = await getPlatformAnalyticsOverview();
  res.status(200).json({ success: true, data });
};

export const getSchoolDetails = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await getSchoolFullDetails(schoolId);
  res.status(200).json({ success: true, data });
};

export const patchSchoolAccountManager = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = updateAccountManagerSchema.parse(req.body);
  const data = await assignSchoolAccountManager({
    schoolId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const patchSchoolProfile = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = updatePlatformSchoolSchema.parse(req.body);
  const data = await updateSchoolProfileForPlatform({
    schoolId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getSchoolAuditLogs = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await getSchoolAuditAndActivityLogs(schoolId);
  res.status(200).json({ success: true, data });
};

export const getSchoolExport = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await exportSchoolDataForPlatform(schoolId);
  res.status(200).json({ success: true, data });
};

export const getPurchases = async (req, res) => {
  const query = listPurchasesQuerySchema.parse(req.query);
  const data = await listSchoolPurchases(query);
  res.status(200).json({ success: true, data });
};

export const getSchoolPurchases = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const query = listPurchasesQuerySchema.parse(req.query);
  const data = await listSchoolPurchases({ ...query, schoolId });
  res.status(200).json({ success: true, data });
};

export const postSchoolPurchase = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = recordPurchaseSchema.parse(req.body);
  const data = await recordSchoolPurchase({
    schoolId,
    ...body,
    recordedBy: req.platformAdmin.id,
  });
  res.status(201).json({ success: true, data });
};

export const getTickets = async (req, res) => {
  const query = listTicketsQuerySchema.parse(req.query);
  const data = await listSupportTickets(query);
  res.status(200).json({ success: true, data });
};

export const postTicket = async (req, res) => {
  const body = createTicketSchema.parse(req.body);
  const data = await createSupportTicket(body);
  res.status(201).json({ success: true, data });
};

export const patchTicket = async (req, res) => {
  const { ticketId } = ticketParamSchema.parse(req.params);
  const body = updateTicketSchema.parse(req.body);
  const data = await modifySupportTicket({ ticketId, ...body });
  res.status(200).json({ success: true, data });
};

export const getGlobalSearch = async (req, res) => {
  const query = globalSearchQuerySchema.parse(req.query);
  const data = await searchPlatform(query);
  res.status(200).json({ success: true, data });
};

export const getNotificationsFeed = async (_req, res) => {
  const data = await listPlatformNotifications();
  res.status(200).json({ success: true, data });
};

export const getPlatformAdmins = async (_req, res) => {
  const data = await listPlatformAdmins();
  res.status(200).json({ success: true, data });
};

export const postApplication = async (req, res) => {
  const body = createApplicationSchema.parse(req.body);
  const data = await createOnboardingApplication({
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const getApplicationDetails = async (req, res) => {
  const { inquiryId } = inquiryParamSchema.parse(req.params);
  const data = await getOnboardingApplicationDetails(inquiryId);
  res.status(200).json({ success: true, data });
};

export const patchApplication = async (req, res) => {
  const { inquiryId } = inquiryParamSchema.parse(req.params);
  const updates = updateApplicationSchema.parse(req.body);
  const data = await updateOnboardingApplication({
    inquiryId,
    updates,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const patchApplicationVerificationCheck = async (req, res) => {
  const { inquiryId, checkType } = applicationCheckParamSchema.parse(req.params);
  const body = updateVerificationCheckSchema.parse(req.body);
  const data = await updateVerificationCheck({
    inquiryId,
    checkType,
    ...body,
    reviewerId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const patchSchoolVerificationCheck = async (req, res) => {
  const { schoolId, checkType } = schoolCheckParamSchema.parse(req.params);
  const body = updateVerificationCheckSchema.parse(req.body);
  const data = await updateVerificationCheck({
    schoolId,
    checkType,
    ...body,
    reviewerId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const patchApplicationVerificationStatus = async (req, res) => {
  const { inquiryId } = inquiryParamSchema.parse(req.params);
  const body = updateVerificationStatusSchema.parse(req.body);
  const data = await transitionVerificationStatus({
    inquiryId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const postApplicationComplete = async (req, res) => {
  const { inquiryId } = inquiryParamSchema.parse(req.params);
  const body = completeApplicationSchema.parse(req.body);
  const data = await completeVerifiedApplication({
    inquiryId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const postPrivateDocumentSignature = async (req, res) => {
  const body = documentUploadSignatureSchema.parse(req.body);
  const data = await createPrivateDocumentSignature(body);
  res.status(200).json({ success: true, data });
};

export const postPrivateDocumentUpload = async (req, res) => {
  const query = documentUploadQuerySchema.parse(req.query);
  const headerName = req.headers['x-document-filename'];
  const originalFilename = decodeURIComponent(
    String(headerName || query.filename || `${query.documentType}.pdf`).slice(0, 255)
  );
  const mimeType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const data = await uploadLocalPrivateDocument({
    inquiryId: query.inquiryId ?? null,
    schoolId: query.schoolId ?? null,
    documentType: query.documentType,
    originalFilename,
    mimeType,
    buffer: req.body,
    uploadedByAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const postRegisterPrivateDocument = async (req, res) => {
  const body = registerPrivateDocumentSchema.parse(req.body);
  const data = await registerPrivateDocument({
    ...body,
    uploadedByAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const patchReviewPrivateDocument = async (req, res) => {
  const { documentId } = documentParamSchema.parse(req.params);
  const body = reviewDocumentSchema.parse(req.body);
  const data = await reviewPrivateDocument({
    documentId,
    ...body,
    platformAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getDocumentSignedUrl = async (req, res) => {
  const { documentId } = documentParamSchema.parse(req.params);
  const data = await getPrivateDocumentSignedUrl(documentId);
  res.status(200).json({ success: true, data });
};

export const getPrivateDocumentFile = async (req, res) => {
  const { documentId } = documentParamSchema.parse(req.params);
  const { exp, sig } = documentFileQuerySchema.parse(req.query);
  const { filePath, mimeType, originalFilename } = await resolvePrivateDocumentDownload({
    documentId,
    exp,
    sig,
  });
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'Stored private document not found' });
  }
  const safeName = String(originalFilename || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
  return res.sendFile(filePath);
};

export const getPlatformStaff = async (_req, res) => {
  const data = await listPlatformStaffDirectory();
  res.status(200).json({ success: true, data });
};

export const postPlatformStaff = async (req, res) => {
  const body = createPlatformStaffSchema.parse(req.body);
  const data = await createPlatformStaffMember({
    ...body,
    createdByAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const patchPlatformStaff = async (req, res) => {
  const { adminId } = staffParamSchema.parse(req.params);
  const body = updatePlatformStaffSchema.parse(req.body);
  const data = await updatePlatformStaffMember({
    targetAdminId: adminId,
    actorAdminId: req.platformAdmin.id,
    ...body,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const postResetStaff2fa = async (req, res) => {
  const { adminId } = staffParamSchema.parse(req.params);
  const body = resetStaff2faSchema.parse(req.body);
  const data = await resetPlatformStaff2fa({
    targetAdminId: adminId,
    actorAdminId: req.platformAdmin.id,
    reason: body.reason,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getGstInvoice = async (req, res) => {
  const { purchaseId } = purchaseParamSchema.parse(req.params);
  const data = await getPurchaseGstInvoice(purchaseId);
  res.status(200).json({ success: true, data });
};

export const postPurchaseRefund = async (req, res) => {
  const { purchaseId } = purchaseParamSchema.parse(req.params);
  const body = issueRefundSchema.parse(req.body);
  const data = await issuePurchaseRefund({
    purchaseId,
    ...body,
    actorAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getTicketMessages = async (req, res) => {
  const { ticketId } = ticketParamSchema.parse(req.params);
  const data = await listTicketMessagesForPlatform(ticketId);
  res.status(200).json({ success: true, data });
};

export const postTicketMessage = async (req, res) => {
  const { ticketId } = ticketParamSchema.parse(req.params);
  const body = ticketMessageSchema.parse(req.body);
  const data = await addTicketMessageForPlatform({
    ticketId,
    senderPlatformAdminId: req.platformAdmin.id,
    senderName: req.platformAdmin.name,
    message: body.message,
    isInternalNote: body.isInternalNote,
  });
  res.status(201).json({ success: true, data });
};

export const getAnnouncements = async (_req, res) => {
  const data = await listAnnouncementsForPlatform();
  res.status(200).json({ success: true, data });
};

export const postAnnouncement = async (req, res) => {
  const body = createAnnouncementSchema.parse(req.body);
  const data = await createAnnouncementForPlatform({
    ...body,
    actorAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
};

export const patchAnnouncement = async (req, res) => {
  const { announcementId } = announcementParamSchema.parse(req.params);
  const body = updateAnnouncementSchema.parse(req.body);
  const data = await updateAnnouncementForPlatform({
    announcementId,
    ...body,
    actorAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getSecurityAudit = async (req, res) => {
  const query = securityAuditQuerySchema.parse(req.query);
  const data = await getPlatformSecurityOverview(query);
  res.status(200).json({ success: true, data });
};

export const getPlatformSettingsController = async (_req, res) => {
  const data = await getSystemSettings();
  res.status(200).json({ success: true, data });
};

export const putPlatformSettingsController = async (req, res) => {
  const body = updatePlatformSettingsSchema.parse(req.body);
  const data = await saveSystemSettings({
    ...body,
    actorAdminId: req.platformAdmin.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};
