import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense } from '../../middlewares/license.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  getAdminAnnouncements,
  getAdminSupportTicketMessages,
  getAdminSupportTickets,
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
  postAdminSupportTicket,
  postAdminSupportTicketMessage,
} from './admin.controller.js';

const router = Router({ mergeParams: true });

const ticketLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  prefix: 'rl:school-support-ticket',
  message: 'Too many support tickets submitted. Please try again shortly.',
});

// Allow authenticated school admins (even if license is locked) to contact platform support
router.get('/support-tickets', authenticate, requireSchoolRole('admin'), getAdminSupportTickets);
router.post(
  '/support-tickets',
  ticketLimiter,
  authenticate,
  requireSchoolRole('admin'),
  postAdminSupportTicket
);
router.get(
  '/support-tickets/:ticketId/messages',
  authenticate,
  requireSchoolRole('admin'),
  getAdminSupportTicketMessages
);
router.post(
  '/support-tickets/:ticketId/messages',
  ticketLimiter,
  authenticate,
  requireSchoolRole('admin'),
  postAdminSupportTicketMessage
);
router.get('/announcements', authenticate, requireSchoolRole('admin'), getAdminAnnouncements);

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
