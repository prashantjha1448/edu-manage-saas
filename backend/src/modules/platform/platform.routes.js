import { Router } from 'express';
import { authenticate, requirePlatformAdmin } from '../../middlewares/auth.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  createInquiry,
  getInquiries,
  getPlatformSchools,
  patchInquiryStatus,
  provisionInquiry,
} from './platform.controller.js';

const router = Router();

const inquiryLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  prefix: 'rl:platform-inquiry',
  message: 'Too many inquiry submissions. Please try again shortly.',
});

// Public Pan-India School Contact & Onboarding Request Endpoint
router.post('/inquiries', inquiryLimiter, createInquiry);

// Platform Owner (Super-Admin) endpoints ONLY
router.use(authenticate, requirePlatformAdmin);
router.get('/inquiries', getInquiries);
router.patch('/inquiries/:inquiryId/status', patchInquiryStatus);
router.post('/inquiries/:inquiryId/provision', provisionInquiry);
router.get('/schools', getPlatformSchools);

export default router;
