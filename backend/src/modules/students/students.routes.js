import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense } from '../../middlewares/license.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  checkLoginEligibility,
  promote,
  requestActivationOtp,
  verifyActivationOtp,
} from './students.controller.js';

const router = Router({ mergeParams: true });

const otpRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  prefix: 'rl:student-otp',
  message: 'Too many OTP requests. Please try again later.',
});

router.use(authenticate, requireSchoolRole(), requireActiveLicense);

router.get(
  '/:studentId/login-eligibility',
  requireSchoolRole('admin', 'teacher', 'parent', 'student'),
  checkLoginEligibility
);

router.post(
  '/:studentId/promote',
  requireSchoolRole('admin'),
  promote
);

router.post(
  '/:studentId/activation/request-otp',
  otpRateLimiter,
  requireSchoolRole('admin', 'teacher', 'parent'),
  requestActivationOtp
);

router.post(
  '/:studentId/activation/verify',
  otpRateLimiter,
  requireSchoolRole('admin', 'teacher', 'parent'),
  verifyActivationOtp
);

export default router;
