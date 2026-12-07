import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense, requireFeature } from '../../middlewares/license.middleware.js';
import {
  assignFeeToStudents,
  createRazorpayOrder,
  createStructure,
  getStructures,
  getStudentLedger,
  handleRazorpayWebhook,
  recordCashPayment,
  verifyRazorpayPayment,
} from './fees.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole(), requireActiveLicense, requireFeature('fees'));

// Fee Structures & Assignments
router.post('/structures', requireSchoolRole('admin'), createStructure);
router.get('/structures', requireSchoolRole('admin', 'teacher'), getStructures);
router.post('/assign', requireSchoolRole('admin'), assignFeeToStudents);

// Student Fee Ledger
router.get(
  '/students/:studentId',
  requireSchoolRole('admin', 'teacher', 'parent', 'student'),
  getStudentLedger
);

// Payments (Razorpay UPI/Card/Netbanking/EMI + Cash)
router.post(
  '/payments/razorpay/order',
  requireSchoolRole('admin', 'parent', 'student'),
  createRazorpayOrder
);
router.post(
  '/payments/razorpay/verify',
  requireSchoolRole('admin', 'parent', 'student'),
  verifyRazorpayPayment
);
router.post('/payments/cash', requireSchoolRole('admin'), recordCashPayment);

export const razorpayWebhookRouter = Router();
razorpayWebhookRouter.post('/razorpay', handleRazorpayWebhook);

export default router;
