import express, { Router } from 'express';
import {
  authenticatePlatformAdmin,
  requirePlatformPermission,
} from '../../middlewares/platformAuth.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  createInquiry,
  deleteSchoolAdminInvite,
  getAnalyticsOverview,
  getAnnouncements,
  getApplicationDetails,
  getAuditedSupportView,
  getCentralModules,
  getDocumentSignedUrl,
  getErrorEvents,
  getGlobalSearch,
  getGstInvoice,
  getInquiries,
  getLicenseHistory,
  getNotificationsFeed,
  getPlans,
  getPlatformAdmins,
  getPlatformSchools,
  getPlatformSettingsController,
  getPlatformStaff,
  getPrivateDocumentFile,
  getPurchases,
  getRenewalReminders,
  getSchoolAuditLogs,
  getSchoolDetails,
  getSchoolExport,
  getSchoolGovernance,
  getSchoolPurchases,
  getSecurityAudit,
  getSupportAccessLogs,
  getTicketMessages,
  getTickets,
  getUsage,
  patchAnnouncement,
  patchApplication,
  patchApplicationVerificationCheck,
  patchApplicationVerificationStatus,
  patchInquiryStatus,
  patchLicenseStatus,
  patchPlan,
  patchPlatformStaff,
  patchReviewPrivateDocument,
  patchSchoolAccountManager,
  patchSchoolModuleOverride,
  patchSchoolProfile,
  patchSchoolVerificationCheck,
  patchTicket,
  platformLogin,
  platformLogout,
  platformMe,
  platformRefresh,
  platformVerify2fa,
  postAnnouncement,
  postApplication,
  postApplicationComplete,
  postDispatchRenewalReminders,
  postPlan,
  postPlatformEmailOtp,
  postPlatformSchool,
  postPlatformStaff,
  postPrivateDocumentSignature,
  postPrivateDocumentUpload,
  postPurchaseRefund,
  postRecoverAdmin2fa,
  postRegisterPrivateDocument,
  postResetStaff2fa,
  postSchoolAdmin,
  postSchoolLicenseLifecycle,
  postSchoolPurchase,
  postTicket,
  postTicketMessage,
  postTransferPrimaryAdmin,
  postUsageSnapshot,
  provisionInquiry,
  putCentralModule,
  putPlatformSettingsController,
  putSchoolLicense,
} from './platform.controller.js';

const router = Router();

const inquiryLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  prefix: 'rl:platform-inquiry',
  message: 'Too many inquiry submissions. Please try again shortly.',
});

const platformAuthLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  prefix: 'rl:platform-auth',
  message: 'Too many platform sign-in attempts. Please try again shortly.',
});

const platformSearchLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  prefix: 'rl:platform-search',
  message: 'Too many search requests. Please slow down.',
});

// Public Demo Lead Intake (called from landing/ site)
router.post('/inquiries', inquiryLimiter, createInquiry);

// Separate Platform Owner Auth (platform_admins + mandatory TOTP 2FA + separate JWT audience)
router.post('/auth/login', platformAuthLimiter, platformLogin);
router.post('/auth/email-otp', platformAuthLimiter, postPlatformEmailOtp);
router.post('/auth/verify-2fa', platformAuthLimiter, platformVerify2fa);
router.post('/auth/refresh', platformRefresh);
router.post('/auth/logout', platformLogout);

// Short-lived HMAC-signed private document streaming endpoint (never exposes public URLs)
router.get('/documents/:documentId/file', getPrivateDocumentFile);

// Protected Platform Owner endpoints (never accepts school user tokens)
router.use(authenticatePlatformAdmin);

router.get('/auth/me', platformMe);
router.get('/admins', requirePlatformPermission('schools:read'), getPlatformAdmins);
router.get('/analytics/overview', getAnalyticsOverview);
router.get('/search', platformSearchLimiter, getGlobalSearch);
router.get('/notifications', getNotificationsFeed);
router.get('/plans', getPlans);
router.post('/plans', requirePlatformPermission('licenses:write'), postPlan);
router.patch('/plans/:planId', requirePlatformPermission('licenses:write'), patchPlan);
router.get('/modules', getCentralModules);
router.put('/modules', requirePlatformPermission('modules:write'), putCentralModule);
router.get('/licenses/reminders', requirePlatformPermission('billing:read'), getRenewalReminders);
router.post(
  '/licenses/reminders/dispatch',
  requirePlatformPermission('billing:write'),
  postDispatchRenewalReminders
);

router.get('/inquiries', requirePlatformPermission('schools:read'), getInquiries);
router.patch(
  '/inquiries/:inquiryId/status',
  requirePlatformPermission('verification:write'),
  patchInquiryStatus
);
router.post(
  '/inquiries/:inquiryId/provision',
  requirePlatformPermission('schools:write'),
  provisionInquiry
);

router.post('/applications', requirePlatformPermission('verification:write'), postApplication);
router.get('/applications/:inquiryId', requirePlatformPermission('schools:read'), getApplicationDetails);
router.patch(
  '/applications/:inquiryId',
  requirePlatformPermission('verification:write'),
  patchApplication
);
router.patch(
  '/applications/:inquiryId/verification-checks/:checkType',
  requirePlatformPermission('verification:write'),
  patchApplicationVerificationCheck
);
router.patch(
  '/applications/:inquiryId/verification-status',
  requirePlatformPermission('verification:write'),
  patchApplicationVerificationStatus
);
router.post(
  '/applications/:inquiryId/complete',
  requirePlatformPermission('verification:write'),
  postApplicationComplete
);

router.post(
  '/documents/upload-signature',
  requirePlatformPermission('documents:write'),
  postPrivateDocumentSignature
);
router.post(
  '/documents/upload',
  requirePlatformPermission('documents:write'),
  express.raw({
    type: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
    limit: '6mb',
  }),
  postPrivateDocumentUpload
);
router.post(
  '/documents/register',
  requirePlatformPermission('documents:write'),
  postRegisterPrivateDocument
);
router.patch(
  '/documents/:documentId/review',
  requirePlatformPermission('documents:write'),
  patchReviewPrivateDocument
);
router.get(
  '/documents/:documentId/signed-url',
  requirePlatformPermission('documents:read'),
  getDocumentSignedUrl
);

router.get('/schools', getPlatformSchools);
router.post('/schools', requirePlatformPermission('schools:write'), postPlatformSchool);
router.get('/schools/:schoolId/details', getSchoolDetails);
router.patch('/schools/:schoolId', requirePlatformPermission('schools:write'), patchSchoolProfile);
router.patch(
  '/schools/:schoolId/verification-checks/:checkType',
  requirePlatformPermission('verification:write'),
  patchSchoolVerificationCheck
);
router.patch(
  '/schools/:schoolId/account-manager',
  requirePlatformPermission('schools:write'),
  patchSchoolAccountManager
);
router.get('/schools/:schoolId/audit-logs', requirePlatformPermission('security:read'), getSchoolAuditLogs);
router.get('/schools/:schoolId/export', requirePlatformPermission('schools:read'), getSchoolExport);
router.get('/schools/:schoolId/admins/governance', requirePlatformPermission('schools:read'), getSchoolGovernance);
router.post(
  '/schools/:schoolId/admins',
  requirePlatformPermission('schools:write'),
  postSchoolAdmin
);
router.post(
  '/schools/:schoolId/admins/invite',
  requirePlatformPermission('schools:write'),
  postSchoolAdmin
);
router.delete(
  '/schools/:schoolId/admins/invites/:invitationId',
  requirePlatformPermission('schools:write'),
  deleteSchoolAdminInvite
);
router.post(
  '/schools/:schoolId/admins/transfer-primary',
  requirePlatformPermission('schools:write'),
  postTransferPrimaryAdmin
);
router.post(
  '/schools/:schoolId/admins/:userId/recover-2fa',
  requirePlatformPermission('schools:write'),
  postRecoverAdmin2fa
);
router.put('/schools/:schoolId/license', requirePlatformPermission('licenses:write'), putSchoolLicense);
router.patch(
  '/schools/:schoolId/license/status',
  requirePlatformPermission('licenses:write'),
  patchLicenseStatus
);
router.post(
  '/schools/:schoolId/license/lifecycle',
  requirePlatformPermission('licenses:write'),
  postSchoolLicenseLifecycle
);
router.get('/schools/:schoolId/license/history', requirePlatformPermission('schools:read'), getLicenseHistory);
router.patch(
  '/schools/:schoolId/modules/:moduleCode',
  requirePlatformPermission('modules:write'),
  patchSchoolModuleOverride
);
router.get('/schools/:schoolId/usage', requirePlatformPermission('schools:read'), getUsage);
router.post('/schools/:schoolId/usage/snapshot', requirePlatformPermission('support:read'), postUsageSnapshot);
router.get('/schools/:schoolId/purchases', requirePlatformPermission('billing:read'), getSchoolPurchases);
router.post('/schools/:schoolId/purchases', requirePlatformPermission('billing:write'), postSchoolPurchase);
router.get('/schools/:schoolId/support-view', requirePlatformPermission('support:read'), getAuditedSupportView);

router.get('/purchases', requirePlatformPermission('billing:read'), getPurchases);
router.get('/purchases/:purchaseId/invoice', requirePlatformPermission('billing:read'), getGstInvoice);
router.post('/purchases/:purchaseId/refund', requirePlatformPermission('billing:write'), postPurchaseRefund);
router.get('/tickets', requirePlatformPermission('support:read'), getTickets);
router.post('/tickets', requirePlatformPermission('support:write'), postTicket);
router.patch('/tickets/:ticketId', requirePlatformPermission('support:write'), patchTicket);
router.get('/tickets/:ticketId/messages', requirePlatformPermission('support:read'), getTicketMessages);
router.post('/tickets/:ticketId/messages', requirePlatformPermission('support:write'), postTicketMessage);
router.get('/announcements', requirePlatformPermission('schools:read'), getAnnouncements);
router.post('/announcements', requirePlatformPermission('announcements:write'), postAnnouncement);
router.patch(
  '/announcements/:announcementId',
  requirePlatformPermission('announcements:write'),
  patchAnnouncement
);
router.get('/errors', requirePlatformPermission('support:read'), getErrorEvents);
router.get('/support-logs', requirePlatformPermission('support:read'), getSupportAccessLogs);
router.get('/staff', requirePlatformPermission('staff:read'), getPlatformStaff);
router.post('/staff', requirePlatformPermission('staff:write'), postPlatformStaff);
router.patch('/staff/:adminId', requirePlatformPermission('staff:write'), patchPlatformStaff);
router.post('/staff/:adminId/reset-2fa', requirePlatformPermission('staff:write'), postResetStaff2fa);
router.get('/security/overview', requirePlatformPermission('security:read'), getSecurityAudit);
router.get('/settings', requirePlatformPermission('settings:read'), getPlatformSettingsController);
router.put('/settings', requirePlatformPermission('settings:write'), putPlatformSettingsController);

export default router;
