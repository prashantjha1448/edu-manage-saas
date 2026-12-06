import {
  createInquirySchema,
  createPlatformSchoolSchema,
  createSchoolAdminSchema,
  inquiryParamSchema,
  listErrorsQuerySchema,
  listInquiriesQuerySchema,
  platformLoginSchema,
  platformVerify2faSchema,
  provisionInquirySchema,
  schoolParamSchema,
  supportViewQuerySchema,
  updateInquiryStatusSchema,
  updateLicenseStatusSchema,
  upsertLicenseSchema,
} from './platform.schema.js';
import {
  assignOrUpdateSchoolLicense,
  createAdminForSchool,
  createSchoolForPlatform,
  getSchoolUsage,
  getSupportSchoolView,
  listPlans,
  listPlatformErrors,
  listPlatformSchoolsSummary,
  listSchoolInquiries,
  listSupportLogs,
  loginPlatformAdminWithPassword,
  logoutPlatformAdmin,
  markInquiryStatus,
  provisionSchoolFromInquiry,
  refreshPlatformSession,
  snapshotSchoolUsage,
  submitSchoolInquiry,
  updateLicenseStatus,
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
