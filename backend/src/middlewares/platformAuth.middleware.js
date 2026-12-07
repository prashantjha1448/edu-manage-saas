import { ApiError } from '../utils/ApiError.js';
import { verifyPlatformAccessToken } from '../utils/jwt.js';
import { findPlatformAdminById } from '../modules/platform/platform.repository.js';

export const PLATFORM_ROLES = [
  'owner',
  'super_admin',
  'verification_manager',
  'billing_manager',
  'support_manager',
  'technical_admin',
];

export const PLATFORM_ROLE_PERMISSIONS = {
  owner: ['*'],
  super_admin: [
    'schools:read',
    'schools:write',
    'verification:write',
    'documents:read',
    'documents:write',
    'billing:read',
    'billing:write',
    'licenses:write',
    'modules:read',
    'modules:write',
    'support:read',
    'support:write',
    'announcements:write',
    'security:read',
    'staff:read',
    'settings:read',
  ],
  verification_manager: [
    'schools:read',
    'verification:write',
    'documents:read',
    'documents:write',
    'security:read',
  ],
  billing_manager: [
    'schools:read',
    'billing:read',
    'billing:write',
    'licenses:write',
    'documents:read',
    'security:read',
  ],
  support_manager: [
    'schools:read',
    'support:read',
    'support:write',
    'announcements:write',
    'security:read',
  ],
  technical_admin: [
    'schools:read',
    'modules:read',
    'modules:write',
    'support:read',
    'settings:read',
    'settings:write',
    'security:read',
  ],
};

export const getPermissionsForPlatformRole = (role = 'owner') =>
  PLATFORM_ROLE_PERMISSIONS[role] || [];

export const hasPlatformPermission = (admin, permission) => {
  if (!admin || !admin.is_active) return false;
  const role = admin.role || 'owner';
  const perms = getPermissionsForPlatformRole(role);
  return perms.includes('*') || perms.includes(permission);
};

export const requirePlatformPermission = (...requiredPermissions) => {
  return (req, _res, next) => {
    const admin = req.platformAdmin;
    if (!admin) {
      throw new ApiError(401, 'Platform authentication required');
    }
    const allowed = requiredPermissions.every((perm) => hasPlatformPermission(admin, perm));
    if (!allowed) {
      throw new ApiError(
        403,
        `Platform role "${admin.role || 'owner'}" lacks required permission: ${requiredPermissions.join(', ')}`
      );
    }
    next();
  };
};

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

    const role = admin.role || 'owner';
    req.platformAdmin = {
      ...admin,
      role,
      permissions: getPermissionsForPlatformRole(role),
    };
    next();
  };
};

export const authenticatePlatformAdmin = createAuthenticatePlatformAdmin();
