import { ApiError } from '../utils/ApiError.js';
import { verifyPlatformAccessToken } from '../utils/jwt.js';
import { findPlatformAdminById } from '../modules/platform/platform.repository.js';

export const createAuthenticatePlatformAdmin = (
  deps = { findPlatformAdminById, verifyPlatformAccessToken }
) => {
  return async (req, _res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new ApiError(401, 'Platform authentication required');
    }

    const token = authHeader.slice(7).trim();
    const verifyFn = deps.verifyPlatformAccessToken || verifyPlatformAccessToken;
    const decoded = verifyFn(token);

    if (!decoded?.mfaVerified || !decoded?.platformAdminId) {
      throw new ApiError(403, 'Two-factor authentication required');
    }

    const admin = await deps.findPlatformAdminById(decoded.platformAdminId);
    if (!admin || !admin.is_active) {
      throw new ApiError(401, 'Platform admin account not found or inactive');
    }

    req.platformAdmin = admin;
    next();
  };
};

export const authenticatePlatformAdmin = createAuthenticatePlatformAdmin();
