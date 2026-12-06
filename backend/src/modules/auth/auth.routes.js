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
  max: 15,
  prefix: 'rl:login',
  message: 'Too many login attempts. Please try again later.',
});

router.post('/login', loginRateLimiter, login);
router.post('/admin/email-otp', loginRateLimiter, postAdminEmailOtp);
router.post('/admin/verify-2fa', loginRateLimiter, verifyAdmin2fa);
router.get('/admin-invite/:token', loginRateLimiter, getAdminInvite);
router.post('/admin-invite/accept', loginRateLimiter, postAcceptAdminInvite);
router.post('/password-reset/request', loginRateLimiter, postPasswordResetRequest);
router.post('/password-reset/confirm', loginRateLimiter, postPasswordResetConfirm);
router.post('/mobile/login', loginRateLimiter, mobileLogin);
router.post('/mobile/verify-2fa', loginRateLimiter, mobileVerify2fa);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.get('/me', authenticate, me);

export const meRouter = Router();
meRouter.get('/contexts', authenticate, meContexts);
meRouter.post('/deletion-request', authenticate, postDeletionRequest);

export default router;
