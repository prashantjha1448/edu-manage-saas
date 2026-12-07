import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import { assertInSchool, writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });
router.use(requireFeature('custom_website'), requireAnyPermission('cms.view', 'cms.manage'));

const siteUpdateSchema = z.object({
  isPublished: z.boolean().optional(),
  tagline: z.string().trim().max(200).nullable().optional(),
  board: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  address: z.string().trim().max(500).nullable().optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  logoPublicId: z.string().trim().max(500).nullable().optional(),
  primaryColor: z.string().trim().max(16).optional(),
  accentColor: z.string().trim().max(16).optional(),
  heroHeading: z.string().trim().max(200).nullable().optional(),
  heroSubheading: z.string().trim().max(500).nullable().optional(),
  heroImageUrl: z.string().trim().max(500).nullable().optional(),
  heroImagePublicId: z.string().trim().max(500).nullable().optional(),
  promoVideoUrl: z.string().trim().max(500).nullable().optional(),
  aboutHeading: z.string().trim().max(160).nullable().optional(),
  aboutText: z.string().trim().max(3000).nullable().optional(),
  principalMessage: z.string().trim().max(3000).nullable().optional(),
  contactEmail: z.string().trim().email().nullable().optional().or(z.literal('')),
  contactPhone: z.string().trim().max(25).nullable().optional(),
  footerText: z.string().trim().max(400).nullable().optional(),
  banners: z.array(z.object({ title: z.string(), imageUrl: z.string(), link: z.string().optional() })).optional(),
  galleryUrls: z.array(z.string()).optional(),
});

const cmsPageSchema = z.object({
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),
  title: z.string().trim().min(2).max(160),
  content: z.string().max(20000).default(''),
  mediaUrls: z.array(z.string()).default([]),
  isPublished: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(0),
});

router.get('/site', async (req, res) => {
  const [{ rows: siteRows }, { rows: pages }] = await Promise.all([
    pool.query(`SELECT * FROM school_sites WHERE school_id = $1 LIMIT 1`, [req.schoolId]),
    pool.query(`SELECT * FROM school_cms_pages WHERE school_id = $1 ORDER BY sort_order ASC, id ASC`, [req.schoolId]),
  ]);
  res.json({ success: true, data: { site: siteRows[0] || null, pages } });
});

router.put('/site', async (req, res) => {
  const body = siteUpdateSchema.parse(req.body);
  const { rows } = await pool.query(
    `UPDATE school_sites
     SET is_published = COALESCE($2, is_published),
         tagline = CASE WHEN $3::boolean THEN $4 ELSE tagline END,
         board = COALESCE($5, board),
         city = COALESCE($6, city),
         address = CASE WHEN $7::boolean THEN $8 ELSE address END,
         logo_url = CASE WHEN $9::boolean THEN $10 ELSE logo_url END,
         logo_public_id = CASE WHEN $33::boolean THEN $34 ELSE logo_public_id END,
         primary_color = COALESCE($11, primary_color),
         accent_color = COALESCE($12, accent_color),
         hero_heading = CASE WHEN $13::boolean THEN $14 ELSE hero_heading END,
         hero_subheading = CASE WHEN $15::boolean THEN $16 ELSE hero_subheading END,
         hero_image_url = CASE WHEN $17::boolean THEN $18 ELSE hero_image_url END,
         hero_image_public_id = CASE WHEN $35::boolean THEN $36 ELSE hero_image_public_id END,
         promo_video_url = CASE WHEN $19::boolean THEN $20 ELSE promo_video_url END,
         about_text = CASE WHEN $21::boolean THEN $22 ELSE about_text END,
         principal_message = CASE WHEN $23::boolean THEN $24 ELSE principal_message END,
         contact_email = CASE WHEN $25::boolean THEN $26 ELSE contact_email END,
         contact_phone = CASE WHEN $27::boolean THEN $28 ELSE contact_phone END,
         footer_text = CASE WHEN $29::boolean THEN $30 ELSE footer_text END,
         banners = COALESCE($31::jsonb, banners),
         gallery_urls = COALESCE($32::jsonb, gallery_urls),
         updated_at = NOW()
     WHERE school_id = $1
     RETURNING *`,
    [
      req.schoolId,
      body.isPublished ?? null,
      Object.hasOwn(body, 'tagline'), body.tagline ?? null,
      body.board ?? null,
      body.city ?? null,
      Object.hasOwn(body, 'address'), body.address ?? null,
      Object.hasOwn(body, 'logoUrl'), body.logoUrl || null,
      body.primaryColor ?? null,
      body.accentColor ?? null,
      Object.hasOwn(body, 'heroHeading'), body.heroHeading ?? null,
      Object.hasOwn(body, 'heroSubheading'), body.heroSubheading ?? null,
      Object.hasOwn(body, 'heroImageUrl'), body.heroImageUrl || null,
      Object.hasOwn(body, 'promoVideoUrl'), body.promoVideoUrl || null,
      Object.hasOwn(body, 'aboutText'), body.aboutText ?? null,
      Object.hasOwn(body, 'principalMessage'), body.principalMessage ?? null,
      Object.hasOwn(body, 'contactEmail'), body.contactEmail || null,
      Object.hasOwn(body, 'contactPhone'), body.contactPhone ?? null,
      Object.hasOwn(body, 'footerText'), body.footerText ?? null,
      body.banners ? JSON.stringify(body.banners) : null,
      body.galleryUrls ? JSON.stringify(body.galleryUrls) : null,
      Object.hasOwn(body, 'logoPublicId'), body.logoPublicId || null,
      Object.hasOwn(body, 'heroImagePublicId'), body.heroImagePublicId || null,
    ]
  );
  await writeAdminAudit({ req, entityType: 'school_website', entityId: req.schoolId, action: 'update_cms', metadata: body });
  res.json({ success: true, data: rows[0] });
});

router.post('/pages', async (req, res) => {
  const body = cmsPageSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO school_cms_pages (school_id, slug, title, content, media_urls, is_published, sort_order, updated_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
     ON CONFLICT (school_id, slug) DO UPDATE
       SET title = EXCLUDED.title, content = EXCLUDED.content, media_urls = EXCLUDED.media_urls,
           is_published = EXCLUDED.is_published, sort_order = EXCLUDED.sort_order, updated_by = EXCLUDED.updated_by, updated_at = NOW()
     RETURNING *`,
    [req.schoolId, body.slug, body.title, body.content, JSON.stringify(body.mediaUrls), body.isPublished, body.sortOrder, req.user.id]
  );
  await writeAdminAudit({ req, entityType: 'cms_page', entityId: rows[0].id, action: 'upsert', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/pages/:pageId', async (req, res) => {
  const pageId = Number(req.params.pageId);
  await assertInSchool('school_cms_pages', pageId, req.schoolId, 'CMS page');
  await pool.query('DELETE FROM school_cms_pages WHERE id = $1 AND school_id = $2', [pageId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'cms_page', entityId: pageId, action: 'delete' });
  res.json({ success: true, message: 'CMS page deleted' });
});

export default router;
