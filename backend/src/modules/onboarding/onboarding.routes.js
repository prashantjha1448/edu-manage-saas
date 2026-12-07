import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense } from '../../middlewares/license.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  approve,
  reject,
  resubmit,
  submit,
  verifyDocs,
  verifyOtp,
} from './onboarding.controller.js';

const router = Router({ mergeParams: true });

const intakeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  prefix: 'rl:onboarding',
  message: 'Too many onboarding requests. Please try again later.',
});

// Applicant / public intake & OTP verification
router.post('/apply', intakeLimiter, submit);
router.post('/:applicationId/verify-otp', intakeLimiter, verifyOtp);
router.post('/:applicationId/resubmit', intakeLimiter, resubmit);

// Admin-only verification, approval & rejection
router.post('/:applicationId/verify-docs', authenticate, requireSchoolRole('admin'), requireActiveLicense, verifyDocs);
router.post('/:applicationId/approve', authenticate, requireSchoolRole('admin'), requireActiveLicense, approve);
router.post('/:applicationId/reject', authenticate, requireSchoolRole('admin'), requireActiveLicense, reject);

export default router;
