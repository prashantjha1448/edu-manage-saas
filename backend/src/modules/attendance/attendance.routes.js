import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense, requireFeature } from '../../middlewares/license.middleware.js';
import {
  getClassSheet,
  getEmployeesByDate,
  getStudentHistory,
  markEmployee,
  markStudentsBulk,
} from './attendance.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole(), requireActiveLicense, requireFeature('attendance'));

// Student attendance
router.post('/students/bulk', requireSchoolRole('admin', 'teacher'), markStudentsBulk);
router.get('/students', requireSchoolRole('admin', 'teacher'), getClassSheet);
router.get(
  '/students/:studentId',
  requireSchoolRole('admin', 'teacher', 'parent', 'student'),
  getStudentHistory
);

// Employee (teacher + guard/driver/clerk/peon) attendance
router.post('/employees', requireSchoolRole('admin'), markEmployee);
router.get('/employees', requireSchoolRole('admin'), getEmployeesByDate);

export default router;
