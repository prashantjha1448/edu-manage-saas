import { z } from 'zod';

const timeString = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Time must be HH:MM or HH:MM:SS');

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const routeParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  routeId: z.coerce.number().int().positive(),
});

export const studentParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
});

export const createRouteSchema = z.object({
  routeName: z.string().trim().min(2).max(100),
  routeCode: z.string().trim().min(2).max(30),
  vehicleNumber: z.string().trim().min(4).max(30),
  driverStaffId: z.number().int().positive().nullable().optional(),
  helperName: z.string().trim().max(100).nullable().optional(),
  capacity: z.number().int().positive().nullable().optional(),
});

export const createStopSchema = z.object({
  stopName: z.string().trim().min(2).max(120),
  stopOrder: z.number().int().positive(),
  pickupTime: timeString,
  dropTime: timeString,
  monthlyFeePaise: z.number().int().min(0).default(0),
});

export const assignBusSchema = z.object({
  studentId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  routeId: z.number().int().positive(),
  stopId: z.number().int().positive(),
});
