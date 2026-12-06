import express, { Router } from 'express';
import { authenticatePlatformAdmin } from '../../middlewares/platformAuth.middleware.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import {
  createInquiry,
  deleteSchoolAdminInvite,
  getAnalyticsOverview,
  getApplicationDetails,
  getAuditedSupportView,
  getCentralModules,
  getDocumentSignedUrl,
  getErrorEvents,
  getGlobalSearch,
  getInquiries,
  getLicenseHistory,
  getNotificationsFeed,
  getPlans,
  getPlatformAdmins,
  getPlatformSchools,
  getPrivateDocumentFile,
  getPurchases,
  getRenewalReminders,
  getSchoolAuditLogs,
  getSchoolDetails,
  getSchoolExport,
  getSchoolGovernance,
  getSchoolPurchases,
  getSupportAccessLogs,
  getTickets,
  getUsage,
  patchApplication,
  patchApplicationVerificationCheck,
  patchApplicationVerificationStatus,
  patchInquiryStatus,
  patchLicenseStatus,
  patchPlan,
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
  postApplication,
  postApplicationComplete,
  postDispatchRenewalReminders,
  postPlan,
  postPlatformSchool,
  postPrivateDocumentSignature,
  postPrivateDocumentUpload,
  postRecoverAdmin2fa,
  postRegisterPrivateDocument,
  postSchoolAdmin,
  postSchoolLicenseLifecycle,
  postSchoolPurchase,
  postTicket,
  postTransferPrimaryAdmin,
  postUsageSnapshot,
  provisionInquiry,
  putCentralModule,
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
router.post('/auth/verify-2fa', platformAuthLimiter, platformVerify2fa);
router.post('/auth/refresh', platformRefresh);
router.post('/auth/logout', platformLogout);

// Short-lived HMAC-signed private document streaming endpoint (never exposes public URLs)
router.get('/documents/:documentId/file', getPrivateDocumentFile);

// Protected Platform Owner endpoints (never accepts school user tokens)
router.use(authenticatePlatformAdmin);

router.get('/auth/me', platformMe);
router.get('/admins', getPlatformAdmins);
router.get('/analytics/overview', getAnalyticsOverview);
router.get('/search', platformSearchLimiter, getGlobalSearch);
router.get('/notifications', getNotificationsFeed);
router.get('/plans', getPlans);
router.post('/plans', postPlan);
router.patch('/plans/:planId', patchPlan);
router.get('/modules', getCentralModules);
router.put('/modules', putCentralModule);
router.get('/licenses/reminders', getRenewalReminders);
router.post('/licenses/reminders/dispatch', postDispatchRenewalReminders);

router.get('/inquiries', getInquiries);
router.patch('/inquiries/:inquiryId/status', patchInquiryStatus);
router.post('/inquiries/:inquiryId/provision', provisionInquiry);

router.post('/applications', postApplication);
router.get('/applications/:inquiryId', getApplicationDetails);
router.patch('/applications/:inquiryId', patchApplication);
router.patch(
  '/applications/:inquiryId/verification-checks/:checkType',
  patchApplicationVerificationCheck
);
router.patch(
  '/applications/:inquiryId/verification-status',
  patchApplicationVerificationStatus
);
router.post('/applications/:inquiryId/complete', postApplicationComplete);

router.post('/documents/upload-signature', postPrivateDocumentSignature);
router.post(
  '/documents/upload',
  express.raw({
    type: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
    limit: '6mb',
  }),
  postPrivateDocumentUpload
);
router.post('/documents/register', postRegisterPrivateDocument);
router.patch('/documents/:documentId/review', patchReviewPrivateDocument);
router.get('/documents/:documentId/signed-url', getDocumentSignedUrl);

router.get('/schools', getPlatformSchools);
router.post('/schools', postPlatformSchool);
router.get('/schools/:schoolId/details', getSchoolDetails);
router.patch('/schools/:schoolId', patchSchoolProfile);
router.patch(
  '/schools/:schoolId/verification-checks/:checkType',
  patchSchoolVerificationCheck
);
router.patch('/schools/:schoolId/account-manager', patchSchoolAccountManager);
router.get('/schools/:schoolId/audit-logs', getSchoolAuditLogs);
router.get('/schools/:schoolId/export', getSchoolExport);
router.get('/schools/:schoolId/admins/governance', getSchoolGovernance);
router.post('/schools/:schoolId/admins', postSchoolAdmin);
router.post('/schools/:schoolId/admins/invite', postSchoolAdmin);
router.delete('/schools/:schoolId/admins/invites/:invitationId', deleteSchoolAdminInvite);
router.post('/schools/:schoolId/admins/transfer-primary', postTransferPrimaryAdmin);
router.post('/schools/:schoolId/admins/:userId/recover-2fa', postRecoverAdmin2fa);
router.put('/schools/:schoolId/license', putSchoolLicense);
router.patch('/schools/:schoolId/license/status', patchLicenseStatus);
router.post('/schools/:schoolId/license/lifecycle', postSchoolLicenseLifecycle);
router.get('/schools/:schoolId/license/history', getLicenseHistory);
router.patch('/schools/:schoolId/modules/:moduleCode', patchSchoolModuleOverride);
router.get('/schools/:schoolId/usage', getUsage);
router.post('/schools/:schoolId/usage/snapshot', postUsageSnapshot);
router.get('/schools/:schoolId/purchases', getSchoolPurchases);
router.post('/schools/:schoolId/purchases', postSchoolPurchase);
router.get('/schools/:schoolId/support-view', getAuditedSupportView);

router.get('/purchases', getPurchases);
router.get('/tickets', getTickets);
router.post('/tickets', postTicket);
router.patch('/tickets/:ticketId', patchTicket);
router.get('/errors', getErrorEvents);
router.get('/support-logs', getSupportAccessLogs);

export default router;
