import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense, requireFeature } from '../../middlewares/license.middleware.js';
import {
  assignStudent,
  createRoute,
  createStop,
  getRoutes,
  getStudentBus,
} from './transport.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole(), requireActiveLicense, requireFeature('transport'));

router.post('/routes', requireSchoolRole('admin'), createRoute);
router.get('/routes', requireSchoolRole(), getRoutes);
router.post('/routes/:routeId/stops', requireSchoolRole('admin'), createStop);
router.post('/assign', requireSchoolRole('admin'), assignStudent);
router.get(
  '/students/:studentId',
  requireSchoolRole('admin', 'teacher', 'parent', 'student'),
  getStudentBus
);

export default router;
