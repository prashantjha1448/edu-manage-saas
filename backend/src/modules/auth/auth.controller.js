import { loginSchema, mobileVerify2faSchema } from './auth.schema.js';
import {
  getCurrentUser,
  getMyContexts,
  initiateMobileLoginWith2fa,
  loginWithPassword,
  logoutUser,
  refreshSession,
  verifyMobileLogin2fa,
} from './auth.service.js';

const REFRESH_COOKIE_NAME = 'refreshToken';

const getBaseCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api/v1/auth',
});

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
