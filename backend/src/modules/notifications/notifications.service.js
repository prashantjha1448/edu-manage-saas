import { pool } from '../../config/db.js';
import { isMongoReady } from '../../config/mongo.js';
import { ApiError } from '../../utils/ApiError.js';
import { escapeHtml, sendBulkEmailsBatched } from '../../utils/mailer.js';
import { NotificationModel, SocialPostModel } from './notifications.model.js';

const defaultDeps = {
  isMongoReady,
  createNotificationsMany: (docs) => NotificationModel.insertMany(docs),
  findUserNotifications: (filter, limit) =>
    NotificationModel.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
  markOneNotificationRead: (id, userId, schoolId) =>
    NotificationModel.findOneAndUpdate(
      { _id: id, recipientUserId: userId, schoolId },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    ).lean(),
  findSchoolUsersByRoles: async (schoolId, targetRoles) => {
    const { rows } = await pool.query(
      `SELECT DISTINCT user_id
       FROM user_school_roles
       WHERE school_id = $1
         AND is_active = TRUE
         AND ($2::text[] IS NULL OR role = ANY($2::text[]))`,
      [schoolId, targetRoles && targetRoles.length > 0 ? targetRoles : null]
    );
    return rows.map((r) => r.user_id);
  },
  findSchoolUserEmailsByRoles: async (schoolId, targetRoles) => {
    const { rows } = await pool.query(
      `SELECT DISTINCT LOWER(u.email) AS email
       FROM user_school_roles usr
       JOIN users u ON u.id = usr.user_id
       WHERE usr.school_id = $1
         AND usr.is_active = TRUE
         AND u.is_active = TRUE
         AND u.email IS NOT NULL
         AND ($2::text[] IS NULL OR usr.role = ANY($2::text[]))`,
      [schoolId, targetRoles && targetRoles.length > 0 ? targetRoles : null]
    );
    return rows.map((r) => r.email);
  },
  sendBulkEmailsBatched,
  createPost: (doc) => SocialPostModel.create(doc),
  findPosts: (filter, limit) =>
    SocialPostModel.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
  findPostById: (id, schoolId) => SocialPostModel.findOne({ _id: id, schoolId }).lean(),
  togglePostLike: async (postId, schoolId, userId, alreadyLiked) => {
    const update = alreadyLiked
      ? { $pull: { likedByUserIds: userId } }
      : { $addToSet: { likedByUserIds: userId } };
    return SocialPostModel.findOneAndUpdate({ _id: postId, schoolId }, update, { new: true }).lean();
  },
};

const assertMongoAvailable = (deps) => {
  if (!deps.isMongoReady()) {
    throw new ApiError(503, 'Notification/Feed service unavailable (MongoDB not connected)');
  }
};

export const listMyNotifications = async (
  { schoolId, userId, unreadOnly = false, limit = 30 },
  deps = defaultDeps
) => {
  assertMongoAvailable(deps);
  const filter = {
    schoolId,
    recipientUserId: userId,
    ...(unreadOnly ? { isRead: false } : {}),
  };
  return deps.findUserNotifications(filter, limit);
};

export const markNotificationAsRead = async (
  { schoolId, userId, notificationId },
  deps = defaultDeps
) => {
  assertMongoAvailable(deps);
  const updated = await deps.markOneNotificationRead(notificationId, userId, schoolId);
  if (!updated) {
    throw new ApiError(404, 'Notification not found');
  }
  return updated;
};

export const broadcastSchoolNotification = async (
  { schoolId, title, body, category = 'announcement', channel = 'in_app', targetRoles = [] },
  deps = defaultDeps
) => {
  assertMongoAvailable(deps);
  const userIds = await deps.findSchoolUsersByRoles(schoolId, targetRoles);
  if (userIds.length === 0) {
    return { sentCount: 0 };
  }

  const docs = userIds.map((recipientUserId) => ({
    schoolId,
    recipientUserId,
    channel,
    category,
    title: title.trim(),
    body: body.trim(),
  }));

  await deps.createNotificationsMany(docs);

  let emailSummary = null;
  if (channel === 'email' && deps.findSchoolUserEmailsByRoles) {
    const emails = await deps.findSchoolUserEmailsByRoles(schoolId, targetRoles);
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    emailSummary = await (deps.sendBulkEmailsBatched || sendBulkEmailsBatched)({
      recipients: emails,
      subject: cleanTitle,
      text: cleanBody,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;padding:20px;border:1px solid #e5e7eb;border-radius:10px;"><h2 style="margin:0 0 8px;">${escapeHtml(cleanTitle)}</h2><p style="margin:0;color:#374151;white-space:pre-line;">${escapeHtml(cleanBody)}</p></div>`,
    });
  }

  return {
    sentCount: docs.length,
    ...(emailSummary && { emailSummary }),
  };
};

export const createFeedPost = async (
  { schoolId, authorUserId, authorName, postType, title, content, mediaUrls = [], targetRoles = [] },
  deps = defaultDeps
) => {
  assertMongoAvailable(deps);
  return deps.createPost({
    schoolId,
    authorUserId,
    authorName,
    postType,
    title: title.trim(),
    content: content.trim(),
    mediaUrls,
    targetRoles,
  });
};

export const listFeedPosts = async (
  { schoolId, postType = null, limit = 20 },
  deps = defaultDeps
) => {
  assertMongoAvailable(deps);
  const filter = { schoolId, ...(postType ? { postType } : {}) };
  return deps.findPosts(filter, limit);
};

export const toggleFeedPostLike = async (
  { schoolId, postId, userId },
  deps = defaultDeps
) => {
  assertMongoAvailable(deps);
  const existing = await deps.findPostById(postId, schoolId);
  if (!existing) {
    throw new ApiError(404, 'Post not found');
  }
  const alreadyLiked = (existing.likedByUserIds || []).includes(userId);
  const updated = await deps.togglePostLike(postId, schoolId, userId, alreadyLiked);
  return {
    postId: updated._id,
    liked: !alreadyLiked,
    likesCount: (updated.likedByUserIds || []).length,
  };
};
