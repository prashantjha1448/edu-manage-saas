import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  consent,
  getOne,
  importToApplication,
  initiate,
} from './transfers.controller.js';

const router = Router({ mergeParams: true });

const transferOtpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  prefix: 'rl:transfer-otp',
  message: 'Too many transfer OTP attempts. Please try again later.',
});

router.use(authenticate);

router.post('/initiate', transferOtpLimiter, requireSchoolRole('admin'), initiate);
router.post('/:transferId/consent', transferOtpLimiter, consent);
router.get('/:transferId', requireSchoolRole('admin'), getOne);
router.post('/:transferId/import', requireSchoolRole('admin'), importToApplication);

export default router;
