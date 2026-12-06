import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense } from '../../middlewares/license.middleware.js';
import { getSalarySlipsMe } from './salary.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole(), requireActiveLicense);

router.get('/me', requireSchoolRole('teacher', 'guard', 'driver'), getSalarySlipsMe);

export default router;
