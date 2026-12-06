import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense, requireFeature } from '../../middlewares/license.middleware.js';
import {
  broadcast,
  createSocialPost,
  getNotifications,
  getSchoolAnnouncements,
  getSocialFeed,
  likeSocialPost,
  markRead,
} from './notifications.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole(), requireActiveLicense, requireFeature('notifications'));

// Postgres-backed school & platform announcements (always available even without MongoDB)
router.get('/announcements', requireSchoolRole(), getSchoolAnnouncements);

// Personal notifications
router.get('/', requireSchoolRole(), getNotifications);
router.patch('/:notificationId/read', requireSchoolRole(), markRead);
router.post('/broadcast', requireSchoolRole('admin', 'teacher'), broadcast);

// Social Activity & Announcements Feed
router.get('/feed', requireSchoolRole(), getSocialFeed);
router.post('/feed', requireSchoolRole('admin', 'teacher'), createSocialPost);
router.post('/feed/:postId/like', requireSchoolRole(), likeSocialPost);

export default router;
