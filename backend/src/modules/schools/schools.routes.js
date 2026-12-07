import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense, requireFeature } from '../../middlewares/license.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  createClassSection,
  createSchoolClass,
  createSchoolSubject,
  createYear,
  getClassSections,
  getSchoolClasses,
  getSchoolSubjects,
  getYears,
  patchSchoolBranding,
  patchSchoolClass,
  register,
  resolvePublicSite,
  setCurrentYear,
} from './schools.controller.js';

const router = Router();

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  prefix: 'rl:school-reg',
  message: 'Too many school registration attempts. Please try again later.',
});

// Public white-label subdomain / custom domain / slug lookup (single school only)
router.get('/resolve', resolvePublicSite);

// Public SaaS onboarding for a new school + initial admin
router.post('/register', registerLimiter, register);

// White-label school website & branding customization (isolated per school admin)
router.patch(
  '/:schoolId/branding',
  authenticate,
  requireSchoolRole('admin'),
  requireActiveLicense,
  requireFeature('custom_website'),
  patchSchoolBranding
);

// Academic Years
router.post('/:schoolId/academic-years', authenticate, requireSchoolRole('admin'), requireActiveLicense, createYear);
router.get('/:schoolId/academic-years', authenticate, requireSchoolRole(), requireActiveLicense, getYears);
router.patch(
  '/:schoolId/academic-years/:yearId/set-current',
  authenticate,
  requireSchoolRole('admin'),
  requireActiveLicense,
  setCurrentYear
);

// Classes (including allowStudentLogin policy flag)
router.post('/:schoolId/classes', authenticate, requireSchoolRole('admin'), requireActiveLicense, createSchoolClass);
router.get('/:schoolId/classes', authenticate, requireSchoolRole(), requireActiveLicense, getSchoolClasses);
router.patch('/:schoolId/classes/:classId', authenticate, requireSchoolRole('admin'), requireActiveLicense, patchSchoolClass);

// Sections
router.post(
  '/:schoolId/classes/:classId/sections',
  authenticate,
  requireSchoolRole('admin'),
  requireActiveLicense,
  createClassSection
);
router.get(
  '/:schoolId/classes/:classId/sections',
  authenticate,
  requireSchoolRole(),
  requireActiveLicense,
  getClassSections
);

// Subjects
router.post('/:schoolId/subjects', authenticate, requireSchoolRole('admin'), requireActiveLicense, createSchoolSubject);
router.get('/:schoolId/subjects', authenticate, requireSchoolRole(), requireActiveLicense, getSchoolSubjects);

export default router;
