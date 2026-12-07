import { Router } from 'express';
import {
  authenticate,
  requireErpWorkspaceAccess,
  requireSchoolRole,
} from '../../middlewares/auth.middleware.js';
import { requireActiveLicense } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  getAdminAnnouncements,
  getAdminSupportTicketMessages,
  getAdminSupportTickets,
  getApplications,
  getAuditLogById,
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
import erpRouter, { getAdminSessionMeta } from '../schoolAdmin/schoolAdmin.routes.js';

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
router.get('/announcements', authenticate, requireErpWorkspaceAccess, getAdminAnnouncements);
router.get('/session-meta', authenticate, requireErpWorkspaceAccess, getAdminSessionMeta);

router.use(authenticate, requireErpWorkspaceAccess, requireActiveLicense);
router.use('/erp', erpRouter);

router.get('/dashboard', getDashboard);
router.get('/applications', requireAnyPermission('admissions.view', 'admissions.manage'), getApplications);

router.get('/students', requireAnyPermission('people.view', 'people.manage'), getStudents);
router.patch('/students/:studentId', requireAnyPermission('people.edit', 'people.manage'), patchStudent);

router.get('/teachers', requireAnyPermission('people.view', 'people.manage'), getTeachers);
router.patch('/teachers/:teacherId', requireAnyPermission('people.edit', 'people.manage'), patchTeacher);

router.get('/staff', requireAnyPermission('people.view', 'people.manage'), getStaff);
router.patch('/staff/:staffId', requireAnyPermission('people.edit', 'people.manage'), patchStaff);

router.patch('/members/:userId/roles', requireAnyPermission('rbac.roles.manage', 'settings.manage'), patchMemberRole);
router.get('/audit-logs', requireAnyPermission('settings.view', 'settings.manage'), getAuditLogs);
router.get('/audit-logs/:logId', requireAnyPermission('settings.view', 'settings.manage'), getAuditLogById);

export default router;
