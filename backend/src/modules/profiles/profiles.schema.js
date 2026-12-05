import { z } from 'zod';

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const studentPhotoParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
});

export const updateMyProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    bio: z.string().trim().max(500).optional(),
    avatarUrl: z.string().url().optional(),
  })
  .refine(
    (d) => d.name !== undefined || d.bio !== undefined || d.avatarUrl !== undefined,
    { message: 'At least one profile field is required' }
  );

export const updateTeacherBioSchema = z.object({
  bio: z.string().trim().min(1).max(500),
});

export const updateStudentPhotoSchema = z.object({
  photoUrl: z.string().url(),
});

export const signUploadSchema = z.object({
  folder: z.enum(['avatars', 'students', 'documents', 'homework', 'social']).default('documents'),
});
