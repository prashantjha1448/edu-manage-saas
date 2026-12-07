import { ApiError } from '../../utils/ApiError.js';
import { findMySalarySlipsFromDb } from './salary.repository.js';

const STAFF_SALARY_ROLES = new Set(['teacher', 'guard', 'driver']);

export const getMySalarySlips = async (
  { schoolId, userId, actorRoles },
  deps = { findMySalarySlipsFromDb }
) => {
  if (!Array.isArray(actorRoles) || !actorRoles.some((r) => STAFF_SALARY_ROLES.has(r))) {
    throw new ApiError(403, 'Salary slips are restricted to authorized school staff');
  }
  return deps.findMySalarySlipsFromDb({ userId, schoolId });
};
