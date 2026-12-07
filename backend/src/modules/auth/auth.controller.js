import { resolveApproxLocation } from '../../utils/clientDevice.js';
import {
  acceptAdminInviteSchema,
  adminEmailOtpSchema,
  adminVerify2faSchema,
  confirmPasswordResetSchema,
  deletionRequestSchema,
  loginSchema,
  mobileVerify2faSchema,
  requestPasswordResetSchema,
} from './auth.schema.js';
import {
  acceptAdminInvite,
  confirmSelfPasswordReset,
  getCurrentUser,
  getMyContexts,
  initiateMobileLoginWith2fa,
  inspectAdminInviteToken,
  loginWithPassword,
  logoutUser,
  refreshSession,
  requestSchoolAdminEmailOtp,
  requestSelfPasswordReset,
  verifyMobileLogin2fa,
  verifySchoolAdminWeb2fa,
} from './auth.service.js';

const REFRESH_COOKIE_NAME = 'refreshToken';

const getBaseCookieOptions = () => {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite = process.env.COOKIE_SAME_SITE || (isProd ? 'none' : 'lax');
  return {
    httpOnly: true,
    sameSite,
    secure: isProd || sameSite === 'none',
    path: '/api/v1/auth',
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
};

const getRefreshCookieOptions = () => ({
  ...getBaseCookieOptions(),
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

export const login = async (req, res) => {
  const payload = loginSchema.parse(req.body);

  const result = await loginWithPassword({
    ...payload,
    clientType: 'web',
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
    approxLocation: resolveApproxLocation({ headers: req.headers, ipAddress: req.ip }),
  });

  if (result.requires2fa) {
    return res.status(200).json({ success: true, data: result });
  }

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());

  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      roles: result.roles,
      clientType: result.clientType,
      accessToken: result.accessToken,
    },
  });
};

export const mobileLogin = async (req, res) => {
  const payload = loginSchema.parse(req.body);
  const result = await initiateMobileLoginWith2fa(payload);

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const mobileVerify2fa = async (req, res) => {
  const payload = mobileVerify2faSchema.parse(req.body);

  const result = await verifyMobileLogin2fa({
    ...payload,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
    approxLocation: resolveApproxLocation({ headers: req.headers, ipAddress: req.ip }),
  });

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());

  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      roles: result.roles,
      clientType: result.clientType,
      accessToken: result.accessToken,
    },
  });
};

export const refresh = async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];

  const { accessToken, refreshToken } = await refreshSession({
    rawRefreshToken,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());

  res.status(200).json({
    success: true,
    data: { accessToken },
  });
};

export const logout = async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await logoutUser(rawRefreshToken);

  res.clearCookie(REFRESH_COOKIE_NAME, getBaseCookieOptions());

  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
};

export const me = async (req, res) => {
  const data = await getCurrentUser(req.user.id, req.clientType);
  res.status(200).json({
    success: true,
    data,
  });
};

export const meContexts = async (req, res) => {
  const data = await getMyContexts(req.user.id);
  res.status(200).json({
    success: true,
    data,
  });
};

export const postAdminEmailOtp = async (req, res) => {
  const payload = adminEmailOtpSchema.parse(req.body);
  const data = await requestSchoolAdminEmailOtp(payload);
  res.status(200).json({ success: true, data });
};

export const verifyAdmin2fa = async (req, res) => {
  const payload = adminVerify2faSchema.parse(req.body);
  const result = await verifySchoolAdminWeb2fa({
    ...payload,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
    approxLocation: resolveApproxLocation({ headers: req.headers, ipAddress: req.ip }),
  });

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      roles: result.roles,
      clientType: result.clientType,
      accessToken: result.accessToken,
    },
  });
};

export const getAdminInvite = async (req, res) => {
  const data = await inspectAdminInviteToken(req.params.token);
  res.status(200).json({ success: true, data });
};

export const postAcceptAdminInvite = async (req, res) => {
  const payload = acceptAdminInviteSchema.parse(req.body);
  const result = await acceptAdminInvite({
    ...payload,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      roles: result.roles,
      clientType: result.clientType,
      accessToken: result.accessToken,
    },
  });
};

export const postPasswordResetRequest = async (req, res) => {
  const payload = requestPasswordResetSchema.parse(req.body);
  const data = await requestSelfPasswordReset({
    email: payload.email,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const postPasswordResetConfirm = async (req, res) => {
  const payload = confirmPasswordResetSchema.parse(req.body);
  const data = await confirmSelfPasswordReset({
    ...payload,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const postDeletionRequest = async (req, res) => {
  const payload = deletionRequestSchema.parse(req.body);
  const { recordAuditLog } = await import('../audit/audit.repository.js');
  const referenceCode = `DEL-${req.user.id}-${Date.now().toString(36).toUpperCase()}`;
  await recordAuditLog({
    schoolId: null,
    actorUserId: req.user.id,
    entityType: 'user',
    entityId: req.user.id,
    action: 'user.account_deletion_requested',
    metadata: {
      referenceCode,
      reason: payload.reason || null,
    },
    ipAddress: req.ip,
  });
  res.status(201).json({
    success: true,
    data: {
      requested: true,
      referenceCode,
      status: 'pending_verification',
      message: 'Account deletion request logged and queued for school verification.',
    },
  });
};
