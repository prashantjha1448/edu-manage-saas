import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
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
  patchSchoolClass,
  register,
  setCurrentYear,
} from './schools.controller.js';

const router = Router();

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  prefix: 'rl:school-reg',
  message: 'Too many school registration attempts. Please try again later.',
});

// Public SaaS onboarding for a new school + initial admin
router.post('/register', registerLimiter, register);

// Academic Years
router.post('/:schoolId/academic-years', authenticate, requireSchoolRole('admin'), createYear);
router.get('/:schoolId/academic-years', authenticate, requireSchoolRole(), getYears);
router.patch(
  '/:schoolId/academic-years/:yearId/set-current',
  authenticate,
  requireSchoolRole('admin'),
  setCurrentYear
);

// Classes (including allowStudentLogin policy flag)
router.post('/:schoolId/classes', authenticate, requireSchoolRole('admin'), createSchoolClass);
router.get('/:schoolId/classes', authenticate, requireSchoolRole(), getSchoolClasses);
router.patch('/:schoolId/classes/:classId', authenticate, requireSchoolRole('admin'), patchSchoolClass);

// Sections
router.post(
  '/:schoolId/classes/:classId/sections',
  authenticate,
  requireSchoolRole('admin'),
  createClassSection
);
router.get(
  '/:schoolId/classes/:classId/sections',
  authenticate,
  requireSchoolRole(),
  getClassSections
);

// Subjects
router.post('/:schoolId/subjects', authenticate, requireSchoolRole('admin'), createSchoolSubject);
router.get('/:schoolId/subjects', authenticate, requireSchoolRole(), getSchoolSubjects);

export default router;
