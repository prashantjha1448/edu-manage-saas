import { ApiError } from '../utils/ApiError.js';
import { verifyAccessToken } from '../utils/jwt.js';
import {
  findUserById,
  findUserRolesInSchool,
  isSessionRevoked,
  verifyUserContextOwnership,
} from '../modules/auth/auth.repository.js';

export const CONTEXT_ERROR_MESSAGE = 'Invalid or unauthorized context';
const VALID_CONTEXT_TYPES = new Set(['teacher', 'student', 'parent', 'guard', 'driver']);

export const createAuthenticate = (deps = { findUserById, isSessionRevoked }) => {
  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new ApiError(401, 'Authentication required');
    }

    const token = authHeader.slice(7).trim();
    const decoded = verifyAccessToken(token);

    const user = await deps.findUserById(decoded.userId);
    if (!user || !user.is_active || user.account_status === 'suspended') {
      throw new ApiError(401, 'Account not found or inactive');
    }

    if (
      user.force_logout_after &&
      decoded.iat &&
      decoded.iat * 1000 < new Date(user.force_logout_after).getTime()
    ) {
      throw new ApiError(401, 'Session invalidated. Please sign in again.');
    }

    if (decoded.sessionId && typeof deps.isSessionRevoked === 'function') {
      const revoked = await deps.isSessionRevoked(decoded.sessionId);
      if (revoked) {
        throw new ApiError(401, 'Session has been revoked. Please sign in again.');
      }
    }

    req.user = user;
    req.sessionId = decoded.sessionId || null;
    req.clientType = decoded.clientType === 'mobile' ? 'mobile' : 'web';
    next();
  };
};

export const authenticate = createAuthenticate();

export const createRequireSchoolRole = (deps = { findUserRolesInSchool }) => {
  return (...allowedRoles) => {
    return async (req, res, next) => {
      if (!req.user) {
        throw new ApiError(401, 'Authentication required');
      }

      const rawSchoolId = req.params.schoolId ?? req.headers['x-school-id'];
      const schoolId = Number(rawSchoolId);

      if (!Number.isInteger(schoolId) || schoolId <= 0) {
        throw new ApiError(400, 'Valid schoolId is required');
      }

      if (
        req.clientType === 'mobile' &&
        allowedRoles.length > 0 &&
        allowedRoles.every((role) => role === 'admin')
      ) {
        throw new ApiError(403, 'Admin access web par hai');
      }

      const allRoles = await deps.findUserRolesInSchool(req.user.id, schoolId);
      const userRoles =
        req.clientType === 'mobile'
          ? allRoles.filter((role) => role !== 'admin')
          : allRoles;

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
};

export const requireSchoolRole = createRequireSchoolRole();

const PORTAL_ONLY_ROLES = new Set(['student', 'parent', 'teacher', 'guard', 'driver']);

/**
 * Allows Web ERP access for School Admin ('admin'), built-in staff roles
 * ('principal', 'clerk', 'accountant', 'librarian'), and any active DB custom role
 * assigned in `user_school_role_assignments`. Pure portal users (teacher/student/parent/guard/driver)
 * and mobile tokens receive HTTP 403.
 */
export const createRequireErpWorkspaceAccess = (deps = { findUserRolesInSchool }) => {
  return async (req, _res, next) => {
    if (!req.user) {
      throw new ApiError(401, 'Authentication required');
    }

    const rawSchoolId = req.params.schoolId ?? req.headers['x-school-id'];
    const schoolId = Number(rawSchoolId);

    if (!Number.isInteger(schoolId) || schoolId <= 0) {
      throw new ApiError(400, 'Valid schoolId is required');
    }

    if (req.clientType === 'mobile') {
      throw new ApiError(403, 'Admin access web par hai');
    }

    const allRoles = await deps.findUserRolesInSchool(req.user.id, schoolId);
    if (allRoles.length === 0) {
      throw new ApiError(403, 'Access denied for this school');
    }

    const erpRoles = allRoles.filter((role) => !PORTAL_ONLY_ROLES.has(role));
    if (erpRoles.length === 0) {
      throw new ApiError(403, 'Insufficient permissions in this school');
    }

    req.schoolId = schoolId;
    req.schoolRoles = erpRoles;
    next();
  };
};

export const requireErpWorkspaceAccess = createRequireErpWorkspaceAccess();

/**
 * Factory for active-context verification middleware. Verifies (X-Context-Type, X-Context-Id)
 * ownership in DB and sets req.context + req.schoolId without trusting client schoolId headers.
 */
export const createRequireContext = (deps = { verifyUserContextOwnership }) => {
  return (...allowedTypes) => {
    return async (req, _res, next) => {
      if (!req.user) {
        throw new ApiError(401, 'Authentication required');
      }

      const rawType = req.headers['x-context-type'];
      const rawId = req.headers['x-context-id'];
      if (typeof rawType !== 'string' || rawType.trim() === '' || rawId === undefined || rawId === '') {
        throw new ApiError(400, 'X-Context-Type and X-Context-Id headers are required');
      }

      const contextType = rawType.trim().toLowerCase();
      if (contextType === 'admin') {
        throw new ApiError(403, CONTEXT_ERROR_MESSAGE);
      }

      const contextId = Number(rawId);
      if (!VALID_CONTEXT_TYPES.has(contextType) || !Number.isInteger(contextId) || contextId <= 0) {
        throw new ApiError(400, 'Valid X-Context-Type and X-Context-Id headers are required');
      }

      const owned = await deps.verifyUserContextOwnership({
        userId: req.user.id,
        contextType,
        contextId,
      });

      if (!owned) {
        throw new ApiError(403, CONTEXT_ERROR_MESSAGE);
      }

      if (allowedTypes.length > 0 && !allowedTypes.includes(owned.type)) {
        throw new ApiError(403, CONTEXT_ERROR_MESSAGE);
      }

      if (req.params?.schoolId !== undefined) {
        const routeSchoolId = Number(req.params.schoolId);
        if (!Number.isInteger(routeSchoolId) || routeSchoolId <= 0) {
          throw new ApiError(400, 'Valid schoolId is required');
        }
        if (routeSchoolId !== owned.schoolId) {
          throw new ApiError(403, CONTEXT_ERROR_MESSAGE);
        }
      }

      req.context = owned;
      req.schoolId = owned.schoolId;
      next();
    };
  };
};

export const requireContext = createRequireContext();
