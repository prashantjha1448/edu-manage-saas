import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense } from '../../middlewares/license.middleware.js';
import {
  getProfile,
  patchProfile,
  patchStudentPhoto,
  patchTeacherBio,
  signCloudinaryUpload,
} from './profiles.controller.js';

export const globalProfilesRouter = Router();
globalProfilesRouter.use(authenticate);
globalProfilesRouter.get('/me', getProfile);
globalProfilesRouter.patch('/me', patchProfile);

const schoolProfilesRouter = Router({ mergeParams: true });
schoolProfilesRouter.use(authenticate, requireSchoolRole(), requireActiveLicense);

schoolProfilesRouter.post('/media/sign-upload', requireSchoolRole(), signCloudinaryUpload);
schoolProfilesRouter.patch('/teacher-bio', requireSchoolRole('teacher'), patchTeacherBio);
schoolProfilesRouter.patch(
  '/students/:studentId/photo',
  requireSchoolRole('admin', 'teacher', 'parent', 'student'),
  patchStudentPhoto
);

export default schoolProfilesRouter;
