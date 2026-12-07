import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { ApiError } from './ApiError.js';

export const SCHOOL_ACCESS_AUDIENCE = 'school-user';
export const SCHOOL_REFRESH_AUDIENCE = 'school-user-refresh';
export const SCHOOL_ADMIN_MFA_AUDIENCE = 'school-admin-mfa';
export const MOBILE_2FA_AUDIENCE = 'mobile-2fa';
export const PLATFORM_ACCESS_AUDIENCE = 'platform-admin';
export const PLATFORM_MFA_AUDIENCE = 'platform-admin-mfa';
export const PLATFORM_REFRESH_AUDIENCE = 'platform-admin-refresh';

const getSecret = (envKey) => {
  const secret = process.env[envKey];
  if (!secret || !String(secret).trim()) {
    throw new Error(`Missing required environment variable: ${envKey}`);
  }
  return secret;
};

export const signAccessToken = (payload) => {
  return jwt.sign(payload, getSecret('JWT_ACCESS_SECRET'), {
    expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    audience: SCHOOL_ACCESS_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
};

export const verifyAccessToken = (token) => {
  try {
    return jwt.verify(token, getSecret('JWT_ACCESS_SECRET'), {
      audience: SCHOOL_ACCESS_AUDIENCE,
    });
  } catch {
    throw new ApiError(401, 'Invalid or expired access token');
  }
};

export const signRefreshToken = (payload) => {
  return jwt.sign(payload, getSecret('JWT_REFRESH_SECRET'), {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    audience: SCHOOL_REFRESH_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
};

export const verifyRefreshToken = (token) => {
  try {
    return jwt.verify(token, getSecret('JWT_REFRESH_SECRET'), {
      audience: SCHOOL_REFRESH_AUDIENCE,
    });
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }
};

export const signMobile2faToken = (payload) => {
  return jwt.sign(payload, getSecret('JWT_ACCESS_SECRET'), {
    expiresIn: '5m',
    audience: MOBILE_2FA_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
};

export const verifyMobile2faToken = (token) => {
  try {
    return jwt.verify(token, getSecret('JWT_ACCESS_SECRET'), {
      audience: MOBILE_2FA_AUDIENCE,
    });
  } catch {
    throw new ApiError(401, 'Invalid or expired mobile 2FA challenge token');
  }
};

export const signSchoolAdminMfaToken = (payload) => {
  return jwt.sign(payload, getSecret('JWT_ACCESS_SECRET'), {
    expiresIn: '5m',
    audience: SCHOOL_ADMIN_MFA_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
};

export const verifySchoolAdminMfaToken = (token) => {
  try {
    return jwt.verify(token, getSecret('JWT_ACCESS_SECRET'), {
      audience: SCHOOL_ADMIN_MFA_AUDIENCE,
    });
  } catch {
    throw new ApiError(401, 'Invalid or expired admin 2FA challenge token');
  }
};

export const signPlatformAccessToken = (payload) => {
  return jwt.sign(payload, getSecret('PLATFORM_JWT_SECRET'), {
    expiresIn: process.env.PLATFORM_JWT_ACCESS_EXPIRES_IN || '10m',
    audience: PLATFORM_ACCESS_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
};

export const verifyPlatformAccessToken = (token) => {
  try {
    return jwt.verify(token, getSecret('PLATFORM_JWT_SECRET'), {
      audience: PLATFORM_ACCESS_AUDIENCE,
    });
  } catch {
    throw new ApiError(401, 'Invalid or expired platform admin token');
  }
};

export const signPlatformMfaToken = (payload) => {
  return jwt.sign(payload, getSecret('PLATFORM_JWT_SECRET'), {
    expiresIn: '5m',
    audience: PLATFORM_MFA_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
};

export const verifyPlatformMfaToken = (token) => {
  try {
    return jwt.verify(token, getSecret('PLATFORM_JWT_SECRET'), {
      audience: PLATFORM_MFA_AUDIENCE,
    });
  } catch {
    throw new ApiError(401, 'Invalid or expired platform 2FA challenge token');
  }
};

export const signPlatformRefreshToken = (payload) => {
  return jwt.sign(payload, getSecret('PLATFORM_JWT_REFRESH_SECRET'), {
    expiresIn: process.env.PLATFORM_JWT_REFRESH_EXPIRES_IN || '12h',
    audience: PLATFORM_REFRESH_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
};

export const verifyPlatformRefreshToken = (token) => {
  try {
    return jwt.verify(token, getSecret('PLATFORM_JWT_REFRESH_SECRET'), {
      audience: PLATFORM_REFRESH_AUDIENCE,
    });
  } catch {
    throw new ApiError(401, 'Invalid or expired platform refresh token');
  }
};
