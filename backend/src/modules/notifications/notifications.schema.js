import { z } from 'zod';

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const notificationIdParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  notificationId: z.string().trim().min(1),
});

export const postIdParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  postId: z.string().trim().min(1),
});

export const broadcastNotificationSchema = z.object({
  title: z.string().trim().min(2).max(150),
  body: z.string().trim().min(2).max(1000),
  category: z
    .enum(['fee_receipt', 'attendance', 'exam', 'announcement', 'transfer', 'general'])
    .default('announcement'),
  channel: z.enum(['in_app', 'whatsapp', 'email']).default('in_app'),
  targetRoles: z
    .array(z.enum(['admin', 'teacher', 'student', 'parent', 'guard', 'driver']))
    .default([]),
});

export const createFeedPostSchema = z.object({
  postType: z.enum(['announcement', 'social_activity']).default('social_activity'),
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(2).max(3000),
  mediaUrls: z.array(z.string().url()).max(10).default([]),
  targetRoles: z
    .array(z.enum(['admin', 'teacher', 'student', 'parent', 'guard', 'driver']))
    .default([]),
});
