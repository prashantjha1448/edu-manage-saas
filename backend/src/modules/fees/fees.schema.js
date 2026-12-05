import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const studentFeeParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
});

export const createFeeStructureSchema = z.object({
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  name: z.string().trim().min(2).max(100),
  amountPaise: z.number().int().positive(),
  frequency: z.enum(['one_time', 'monthly', 'quarterly', 'annual']),
  dueDay: z.number().int().min(1).max(28).nullable().optional(),
});

export const assignFeesSchema = z.object({
  feeStructureId: z.number().int().positive(),
  periodLabel: z.string().trim().min(2).max(40),
  dueDate: dateString,
  discountPaise: z.number().int().min(0).default(0),
  studentIds: z.array(z.number().int().positive()).min(1).nullable().optional(),
});

export const createRazorpayOrderSchema = z.object({
  studentFeeId: z.number().int().positive(),
  amountPaise: z.number().int().positive().optional(),
  paymentMode: z.enum(['upi', 'card', 'netbanking', 'emi', 'razorpay']).default('razorpay'),
  idempotencyKey: z.string().trim().min(8).max(100),
});

export const verifyRazorpaySchema = z.object({
  razorpayOrderId: z.string().trim().min(1),
  razorpayPaymentId: z.string().trim().min(1),
  razorpaySignature: z.string().trim().min(1),
  paymentMode: z.enum(['upi', 'card', 'netbanking', 'emi', 'razorpay']).optional(),
});

export const cashPaymentSchema = z.object({
  studentFeeId: z.number().int().positive(),
  amountPaise: z.number().int().positive().optional(),
  idempotencyKey: z.string().trim().min(8).max(100),
});
