import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const leaveIdParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  leaveId: z.coerce.number().int().positive(),
});

export const createLeaveSchema = z.object({
  leaveType: z.enum(['sick', 'casual', 'earned', 'emergency', 'other']),
  startDate: dateString,
  endDate: dateString,
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(600),
  studentId: z.coerce.number().int().positive().optional(),
});

export const updateLeaveStatusSchema = z.object({
  status: z.enum(['approved', 'rejected', 'cancelled']),
  reviewNote: z.string().trim().max(400).optional(),
});
