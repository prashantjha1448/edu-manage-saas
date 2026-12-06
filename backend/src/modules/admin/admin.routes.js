import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense } from '../../middlewares/license.middleware.js';
import {
  getApplications,
  getAuditLogs,
  getDashboard,
  getStaff,
  getStudents,
  getTeachers,
  patchMemberRole,
  patchStaff,
  patchStudent,
  patchTeacher,
} from './admin.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole('admin'), requireActiveLicense);

router.get('/dashboard', getDashboard);
router.get('/applications', getApplications);

router.get('/students', getStudents);
router.patch('/students/:studentId', patchStudent);

router.get('/teachers', getTeachers);
router.patch('/teachers/:teacherId', patchTeacher);

router.get('/staff', getStaff);
router.patch('/staff/:staffId', patchStaff);

router.patch('/members/:userId/roles', patchMemberRole);
router.get('/audit-logs', getAuditLogs);

export default router;
