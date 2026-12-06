import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense } from '../../middlewares/license.middleware.js';
import { getLeaves, patchLeaveStatus, postLeave } from './leaves.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole(), requireActiveLicense);

router.get('/', getLeaves);
router.post('/', requireSchoolRole('admin', 'teacher', 'parent', 'student', 'guard', 'driver'), postLeave);
router.patch('/:leaveId', requireSchoolRole('admin', 'teacher', 'parent', 'student'), patchLeaveStatus);

export default router;
