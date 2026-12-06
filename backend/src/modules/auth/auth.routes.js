import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  login,
  logout,
  me,
  meContexts,
  mobileLogin,
  mobileVerify2fa,
  refresh,
} from './auth.controller.js';

const router = Router();

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  prefix: 'rl:login',
  message: 'Too many login attempts. Please try again later.',
});

router.post('/login', loginRateLimiter, login);
router.post('/mobile/login', loginRateLimiter, mobileLogin);
router.post('/mobile/verify-2fa', loginRateLimiter, mobileVerify2fa);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.get('/me', authenticate, me);

export const meRouter = Router();
meRouter.get('/contexts', authenticate, meContexts);

export default router;
