import {
  createInquirySchema,
  createPlatformSchoolSchema,
  createSchoolAdminSchema,
  createTicketSchema,
  globalSearchQuerySchema,
  inquiryParamSchema,
  listErrorsQuerySchema,
  listInquiriesQuerySchema,
  listPurchasesQuerySchema,
  listTicketsQuerySchema,
  platformLoginSchema,
  platformVerify2faSchema,
  provisionInquirySchema,
  recordPurchaseSchema,
  schoolParamSchema,
  supportViewQuerySchema,
  ticketParamSchema,
  updateAccountManagerSchema,
  updateInquiryStatusSchema,
  updateLicenseStatusSchema,
  updatePlatformSchoolSchema,
  updateTicketSchema,
  upsertLicenseSchema,
} from './platform.schema.js';
import {
  assignOrUpdateSchoolLicense,
  assignSchoolAccountManager,
  createAdminForSchool,
  createSchoolForPlatform,
  createSupportTicket,
  exportSchoolDataForPlatform,
  getPlatformAnalyticsOverview,
  getSchoolAuditAndActivityLogs,
  getSchoolFullDetails,
  getSchoolUsage,
  getSupportSchoolView,
  listPlans,
  listPlatformErrors,
  listPlatformNotifications,
  listPlatformSchoolsSummary,
  listSchoolInquiries,
  listSchoolPurchases,
  listSupportLogs,
  listSupportTickets,
  loginPlatformAdminWithPassword,
  logoutPlatformAdmin,
  markInquiryStatus,
  modifySupportTicket,
  provisionSchoolFromInquiry,
  recordSchoolPurchase,
  refreshPlatformSession,
  searchPlatform,
  snapshotSchoolUsage,
  submitSchoolInquiry,
  updateLicenseStatus,
  updateSchoolProfileForPlatform,
  verifyPlatformAdmin2fa,
} from './platform.service.js';

const PLATFORM_REFRESH_COOKIE = 'platformRefreshToken';

const getPlatformCookieOptions = (withMaxAge = false) => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api/v1/platform/auth',
  ...(withMaxAge && { maxAge: 12 * 60 * 60 * 1000 }),
});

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
  const { status } = listInquiriesQuerySchema.parse(req.query);
  const data = await listSchoolInquiries({ status });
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
  const data = await listPlans();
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
