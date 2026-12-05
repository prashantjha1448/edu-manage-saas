import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { ApiError } from '../../utils/ApiError.js';
import { detectIdentifierType } from '../../utils/identifier.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt.js';
import {
  findRefreshTokenByHash,
  findUserByEmail,
  findUserById,
  findUserByPhone,
  findUsersByCode,
  findUserSchoolRoles,
  revokeAllUserRefreshTokens,
  revokeRefreshToken,
  saveRefreshToken,
} from './auth.repository.js';

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const issueSessionTokens = async ({ userId, userAgent, ipAddress }) => {
  const accessToken = signAccessToken({ userId });
  const refreshToken = signRefreshToken({ userId });
  const refreshTokenHash = hashToken(refreshToken);

  await saveRefreshToken({
    userId,
    tokenHash: refreshTokenHash,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    userAgent,
    ipAddress,
  });

  return { accessToken, refreshToken, refreshTokenHash };
};

const resolveUserByIdentifier = async (identifier, schoolCode) => {
  const { type, value } = detectIdentifierType(identifier);

  if (type === 'email') return findUserByEmail(value);
  if (type === 'phone') return findUserByPhone(value);

  const matches = await findUsersByCode(value, schoolCode);
  if (matches.length === 0) return null;

  const uniqueUserIds = new Set(matches.map((row) => row.id));
  if (uniqueUserIds.size > 1) {
    throw new ApiError(
      409,
      'Multiple accounts match this ID. Please provide your school code.'
    );
  }

  return matches[0];
};

export const loginWithPassword = async ({
  identifier,
  password,
  schoolCode,
  userAgent,
  ipAddress,
}) => {
  const user = await resolveUserByIdentifier(identifier, schoolCode);

  if (!user || !user.is_active || !user.password_hash) {
    throw new ApiError(401, 'Invalid credentials');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordValid) {
    throw new ApiError(401, 'Invalid credentials');
  }

  const roles = await findUserSchoolRoles(user.id);
  const { accessToken, refreshToken } = await issueSessionTokens({
    userId: user.id,
    userAgent,
    ipAddress,
  });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    roles,
    accessToken,
    refreshToken,
  };
};

export const refreshSession = async ({ rawRefreshToken, userAgent, ipAddress }) => {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'Refresh token missing');
  }

  const decoded = verifyRefreshToken(rawRefreshToken);
  const oldTokenHash = hashToken(rawRefreshToken);
  const stored = await findRefreshTokenByHash(oldTokenHash);

  if (!stored) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  if (stored.revoked_at) {
    await revokeAllUserRefreshTokens(stored.user_id);
    throw new ApiError(401, 'Session compromised. Please log in again.');
  }

  if (new Date(stored.expires_at) <= new Date()) {
    throw new ApiError(401, 'Refresh token expired');
  }

  const user = await findUserById(decoded.userId);
  if (!user || !user.is_active) {
    throw new ApiError(401, 'Account is inactive');
  }

  const { accessToken, refreshToken, refreshTokenHash } = await issueSessionTokens({
    userId: user.id,
    userAgent,
    ipAddress,
  });

  await revokeRefreshToken(oldTokenHash, refreshTokenHash);

  return { accessToken, refreshToken };
};

export const logoutUser = async (rawRefreshToken) => {
  if (!rawRefreshToken) return;
  await revokeRefreshToken(hashToken(rawRefreshToken));
};

export const getCurrentUser = async (userId) => {
  const user = await findUserById(userId);
  if (!user || !user.is_active) {
    throw new ApiError(401, 'User not found or inactive');
  }
  const roles = await findUserSchoolRoles(user.id);
  return { user, roles };
};
