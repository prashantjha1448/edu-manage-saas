import { pool } from '../../config/db.js';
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

export const getSchoolAnnouncements = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const [{ rows: events }, { rows: platformNotices }] = await Promise.all([
    pool.query(
      `SELECT id, title, description AS body, event_type AS category,
              start_date, end_date, created_at
       FROM school_events
       WHERE school_id = $1
       ORDER BY start_date DESC, id DESC
       LIMIT 30`,
      [schoolId]
    ),
    pool.query(
      `SELECT id, title, body, severity AS category, starts_at, ends_at, created_at
       FROM platform_announcements
       WHERE is_published = TRUE
         AND (target_scope IN ('all_schools', 'active_schools') OR $1::int = ANY(target_school_ids))
         AND (starts_at IS NULL OR starts_at <= NOW())
         AND (ends_at IS NULL OR ends_at >= NOW())
       ORDER BY created_at DESC
       LIMIT 15`,
      [schoolId]
    ),
  ]);

  const combined = [
    ...platformNotices.map((n) => ({
      id: `platform-${n.id}`,
      source: 'platform',
      title: n.title,
      body: n.body,
      category: n.category || 'info',
      createdAt: n.created_at,
    })),
    ...events.map((ev) => ({
      id: `event-${ev.id}`,
      source: 'school',
      title: ev.title,
      body: ev.body || `${ev.event_type} (${String(ev.start_date).slice(0, 10)})`,
      category: ev.category || 'event',
      startDate: ev.start_date,
      endDate: ev.end_date,
      createdAt: ev.created_at,
    })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.status(200).json({ success: true, data: combined });
};
