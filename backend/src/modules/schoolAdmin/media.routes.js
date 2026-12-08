import express, { Router } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import {
  ALLOWED_MEDIA_FOLDERS,
  createCloudinaryUploadSignature,
  isCloudinaryConfigured,
  saveLocalPublicMediaBuffer,
} from '../../utils/cloudinary.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';

const router = Router({ mergeParams: true });

const mediaLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  prefix: 'rl:erp-media-upload',
  keyScope: 'tenant-user',
  message: 'Too many file uploads. Please slow down.',
});

router.post(
  '/sign-upload',
  mediaLimiter,
  requireAnyPermission('people.manage', 'admissions.create', 'admissions.edit', 'admissions.manage', 'cms.manage', 'settings.manage'),
  async (req, res) => {
    const rawFolder = String(req.body?.folder || 'students').trim();
    const folder = ALLOWED_MEDIA_FOLDERS.includes(rawFolder) ? rawFolder : 'students';
    if (!isCloudinaryConfigured()) {
      if (process.env.NODE_ENV === 'production') {
        throw new ApiError(500, 'Cloudinary storage is required in production');
      }
      return res.json({
        success: true,
        data: {
          configured: false,
          mode: 'local_media',
          folder,
          uploadEndpoint: `/schools/${req.schoolId}/admin/erp/media/upload`,
        },
      });
    }
    const sig = createCloudinaryUploadSignature({ schoolId: req.schoolId, folder });
    res.json({ success: true, data: { configured: true, mode: 'cloudinary', ...sig } });
  }
);

router.post(
  '/upload',
  mediaLimiter,
  requireAnyPermission('people.manage', 'admissions.create', 'admissions.edit', 'admissions.manage', 'cms.manage', 'settings.manage'),
  express.raw({
    type: ['image/png', 'image/jpeg', 'image/webp'],
    limit: '6mb',
  }),
  async (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      throw new ApiError(403, 'Local disk media uploads are disabled in production; use Cloudinary signed uploads');
    }
    const folder = String(req.headers['x-upload-folder'] || req.query.folder || 'students').trim();
    if (!ALLOWED_MEDIA_FOLDERS.includes(folder)) {
      throw new ApiError(400, `Invalid upload folder "${folder}"`);
    }
    const originalFilename = String(req.headers['x-file-name'] || 'upload.png');
    const mimeType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const saved = await saveLocalPublicMediaBuffer({
      schoolId: req.schoolId,
      folder,
      originalFilename,
      mimeType,
      buffer: req.body,
    });
    res.status(201).json({ success: true, data: saved });
  }
);

export default router;
