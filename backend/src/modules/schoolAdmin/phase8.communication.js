import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import { sendBulkEmailsBatched } from '../../utils/mailer.js';
import { assertInSchool, paginatedResponse, parseListQuery, writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });
router.use(
  requireFeature('notifications'),
  requireAnyPermission('communication.view', 'communication.create', 'communication.manage')
);

const noticeSchema = z.object({
  title: z.string().trim().min(2).max(180),
  body: z.string().trim().min(2).max(5000),
  category: z.enum(['notice', 'circular', 'event', 'urgent', 'holiday']).default('notice'),
  targetScope: z.enum(['all', 'roles', 'classes', 'individual']).default('all'),
  targetRoles: z.array(z.string()).default([]),
  targetClassIds: z.array(z.coerce.number().int().positive()).default([]),
  targetUserIds: z.array(z.coerce.number().int().positive()).default([]),
  channels: z.array(z.enum(['in_app', 'email', 'sms', 'push'])).min(1).default(['in_app']),
  templateId: z.coerce.number().int().positive().nullable().optional(),
});

const templateSchema = z.object({
  code: z.string().trim().min(2).max(50),
  name: z.string().trim().min(2).max(100),
  channel: z.enum(['in_app', 'email', 'sms', 'push']).default('in_app'),
  subject: z.string().trim().max(180).nullable().optional(),
  body: z.string().trim().min(2).max(4000),
});

const eventSchema = z.object({
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  title: z.string().trim().min(2).max(150),
  eventType: z.enum(['holiday', 'vacation', 'exam', 'event', 'ptm']).default('event'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().max(1000).nullable().optional(),
});

// ── Targeted Notices / Circulars & Read Status ──
router.get('/notices', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE sn.school_id = $1';
  if (req.query.category) {
    params.push(String(req.query.category));
    where += ` AND sn.category = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (sn.title ILIKE $${params.length} OR sn.body ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM school_notices sn ${where}`, params),
    pool.query(
      `SELECT sn.*, u.name AS created_by_name,
              (SELECT COUNT(*)::int FROM school_notice_reads nr WHERE nr.notice_id = sn.id) AS read_count
       FROM school_notices sn
       LEFT JOIN users u ON u.id = sn.created_by
       ${where}
       ORDER BY sn.published_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/notices', async (req, res) => {
  const body = noticeSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO school_notices
      (school_id, title, body, category, target_scope, target_roles, target_class_ids, target_user_ids, channels, template_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6::text[], $7::int[], $8::int[], $9::text[], $10, $11)
     RETURNING *`,
    [
      req.schoolId,
      body.title,
      body.body,
      body.category,
      body.targetScope,
      body.targetRoles,
      body.targetClassIds,
      body.targetUserIds,
      body.channels,
      body.templateId ?? null,
      req.user.id,
    ]
  );

  // Best-effort email dispatch if email channel selected
  let emailRecipientsCount = 0;
  if (body.channels.includes('email')) {
    const emailQuery =
      body.targetScope === 'roles' && body.targetRoles.length > 0
        ? await pool.query(
            `SELECT DISTINCT LOWER(u.email) AS email FROM user_school_roles usr JOIN users u ON u.id = usr.user_id
             WHERE usr.school_id = $1 AND usr.is_active = TRUE AND u.email IS NOT NULL AND usr.role = ANY($2::text[])`,
            [req.schoolId, body.targetRoles]
          )
        : await pool.query(
            `SELECT DISTINCT LOWER(u.email) AS email FROM user_school_roles usr JOIN users u ON u.id = usr.user_id
             WHERE usr.school_id = $1 AND usr.is_active = TRUE AND u.email IS NOT NULL`,
            [req.schoolId]
          );
    const emails = emailQuery.rows.map((r) => r.email).filter(Boolean);
    emailRecipientsCount = emails.length;
    if (emails.length > 0) {
      await sendBulkEmailsBatched({
        recipients: emails,
        subject: body.title,
        text: body.body,
      }).catch(() => {});
    }
  }

  await writeAdminAudit({ req, entityType: 'school_notice', entityId: rows[0].id, action: 'publish_notice', metadata: { ...body, emailRecipientsCount } });
  res.status(201).json({ success: true, data: { ...rows[0], emailRecipientsCount } });
});

router.delete('/notices/:noticeId', async (req, res) => {
  const noticeId = Number(req.params.noticeId);
  await assertInSchool('school_notices', noticeId, req.schoolId, 'Notice');
  await pool.query('DELETE FROM school_notices WHERE id = $1 AND school_id = $2', [noticeId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'school_notice', entityId: noticeId, action: 'delete' });
  res.json({ success: true, message: 'Notice deleted' });
});

// ── Notification Templates ──
router.get('/templates', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM notification_templates WHERE school_id = $1 ORDER BY id DESC`,
    [req.schoolId]
  );
  res.json({ success: true, data: rows });
});

router.post('/templates', async (req, res) => {
  const body = templateSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO notification_templates (school_id, code, name, channel, subject, body)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (school_id, code) DO UPDATE
       SET name = EXCLUDED.name, channel = EXCLUDED.channel, subject = EXCLUDED.subject, body = EXCLUDED.body
     RETURNING *`,
    [req.schoolId, body.code.toUpperCase(), body.name, body.channel, body.subject ?? null, body.body]
  );
  await writeAdminAudit({ req, entityType: 'notification_template', entityId: rows[0].id, action: 'upsert', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/templates/:templateId', async (req, res) => {
  const templateId = Number(req.params.templateId);
  await assertInSchool('notification_templates', templateId, req.schoolId, 'Template');
  await pool.query('DELETE FROM notification_templates WHERE id = $1 AND school_id = $2', [templateId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'notification_template', entityId: templateId, action: 'delete' });
  res.json({ success: true, message: 'Template deleted' });
});

// ── School Events ──
router.get('/events', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM school_events WHERE school_id = $1 ORDER BY start_date DESC LIMIT 100`,
    [req.schoolId]
  );
  res.json({ success: true, data: rows });
});

router.post('/events', async (req, res) => {
  const body = eventSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO school_events (school_id, academic_year_id, title, event_type, start_date, end_date, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [req.schoolId, body.academicYearId ?? null, body.title, body.eventType, body.startDate, body.endDate, body.description ?? null]
  );
  await writeAdminAudit({ req, entityType: 'school_event', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/events/:eventId', async (req, res) => {
  const eventId = Number(req.params.eventId);
  await assertInSchool('school_events', eventId, req.schoolId, 'Event');
  await pool.query('DELETE FROM school_events WHERE id = $1 AND school_id = $2', [eventId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'school_event', entityId: eventId, action: 'delete' });
  res.json({ success: true, message: 'Event deleted' });
});

export default router;
