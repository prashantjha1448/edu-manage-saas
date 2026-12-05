import { ApiError } from '../utils/ApiError.js';
import { verifyAccessToken } from '../utils/jwt.js';
import {
  findUserById,
  findUserRolesInSchool,
} from '../modules/auth/auth.repository.js';

export const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required');
  }

  const token = authHeader.slice(7).trim();
  const decoded = verifyAccessToken(token);

  const user = await findUserById(decoded.userId);
  if (!user || !user.is_active) {
    throw new ApiError(401, 'Account not found or inactive');
  }

  req.user = user;
  next();
};

export const requireSchoolRole = (...allowedRoles) => {
  return async (req, res, next) => {
    if (!req.user) {
      throw new ApiError(401, 'Authentication required');
    }

    const rawSchoolId = req.params.schoolId ?? req.headers['x-school-id'];
    const schoolId = Number(rawSchoolId);

    if (!Number.isInteger(schoolId) || schoolId <= 0) {
      throw new ApiError(400, 'Valid schoolId is required');
    }

    const userRoles = await findUserRolesInSchool(req.user.id, schoolId);
    if (userRoles.length === 0) {
      throw new ApiError(403, 'Access denied for this school');
    }

    if (
      allowedRoles.length > 0 &&
      !userRoles.some((role) => allowedRoles.includes(role))
    ) {
      throw new ApiError(403, 'Insufficient permissions in this school');
    }

    req.schoolId = schoolId;
    req.schoolRoles = userRoles;
    next();
  };
};
