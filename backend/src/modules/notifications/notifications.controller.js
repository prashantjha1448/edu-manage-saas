import {
  broadcastNotificationSchema,
  createFeedPostSchema,
  notificationIdParamSchema,
  postIdParamSchema,
  schoolParamSchema,
} from './notifications.schema.js';
import {
  broadcastSchoolNotification,
  createFeedPost,
  listFeedPosts,
  listMyNotifications,
  markNotificationAsRead,
  toggleFeedPostLike,
} from './notifications.service.js';

export const getNotifications = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const unreadOnly = req.query.unreadOnly === 'true';
  const data = await listMyNotifications({
    schoolId,
    userId: req.user.id,
    unreadOnly,
  });
  res.status(200).json({ success: true, data });
};

export const markRead = async (req, res) => {
  const { schoolId, notificationId } = notificationIdParamSchema.parse(req.params);
  const data = await markNotificationAsRead({
    schoolId,
    userId: req.user.id,
    notificationId,
  });
  res.status(200).json({ success: true, data });
};

export const broadcast = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = broadcastNotificationSchema.parse(req.body);
  const data = await broadcastSchoolNotification({ schoolId, ...body });
  res.status(201).json({ success: true, data });
};

export const createSocialPost = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createFeedPostSchema.parse(req.body);
  const data = await createFeedPost({
    schoolId,
    authorUserId: req.user.id,
    authorName: req.user.name,
    ...body,
  });
  res.status(201).json({ success: true, data });
};

export const getSocialFeed = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const postType =
    req.query.postType === 'announcement' || req.query.postType === 'social_activity'
      ? req.query.postType
      : null;
  const data = await listFeedPosts({ schoolId, postType });
  res.status(200).json({ success: true, data });
};

export const likeSocialPost = async (req, res) => {
  const { schoolId, postId } = postIdParamSchema.parse(req.params);
  const data = await toggleFeedPostLike({ schoolId, postId, userId: req.user.id });
  res.status(200).json({ success: true, data });
};
