import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  getAdminInvite,
  login,
  logout,
  me,
  meContexts,
  mobileLogin,
  mobileVerify2fa,
  postAcceptAdminInvite,
  postAdminEmailOtp,
  postDeletionRequest,
  postPasswordResetConfirm,
  postPasswordResetRequest,
  refresh,
  verifyAdmin2fa,
} from './auth.controller.js';

const router = Router();

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 15 : 250,
  prefix: 'rl:login',
  keyScope: 'ip',
  message: 'Too many login attempts. Please try again later.',
});

const otpAuthRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 12 : 120,
  prefix: 'rl:auth-otp',
  keyScope: 'ip',
  message: 'Too many OTP verification requests. Please try again later.',
});

router.post('/login', loginRateLimiter, login);
router.post('/admin/email-otp', otpAuthRateLimiter, postAdminEmailOtp);
router.post('/admin/verify-2fa', otpAuthRateLimiter, verifyAdmin2fa);
router.get('/admin-invite/:token', loginRateLimiter, getAdminInvite);
router.post('/admin-invite/accept', loginRateLimiter, postAcceptAdminInvite);
router.post('/password-reset/request', otpAuthRateLimiter, postPasswordResetRequest);
router.post('/password-reset/confirm', otpAuthRateLimiter, postPasswordResetConfirm);
router.post('/mobile/login', loginRateLimiter, mobileLogin);
router.post('/mobile/verify-2fa', otpAuthRateLimiter, mobileVerify2fa);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.get('/me', authenticate, me);

export const meRouter = Router();
meRouter.get('/contexts', authenticate, meContexts);
meRouter.post('/deletion-request', authenticate, postDeletionRequest);

export default router;
