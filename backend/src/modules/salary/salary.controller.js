import { z } from 'zod';
import { getMySalarySlips } from './salary.service.js';

const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const getSalarySlipsMe = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await getMySalarySlips({
    schoolId,
    userId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};
