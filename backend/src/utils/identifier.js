import { ApiError } from './ApiError.js';

export const normalizeEmail = (email) => {
  if (!email || typeof email !== 'string') {
    throw new ApiError(400, 'Invalid email');
  }
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes('@')) {
    throw new ApiError(400, 'Invalid email format');
  }
  return normalized;
};

export const normalizePhone = (phone) => {
  if (!phone || typeof phone !== 'string') {
    throw new ApiError(400, 'Invalid phone number');
  }

  const cleaned = phone.replace(/[\s()-]/g, '');

  if (/^\d{10}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91\d{10}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^\+[1-9]\d{9,14}$/.test(cleaned)) {
    return cleaned;
  }

  throw new ApiError(400, 'Invalid phone number format');
};

export const detectIdentifierType = (rawIdentifier) => {
  if (!rawIdentifier || typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
    throw new ApiError(400, 'Login identifier is required');
  }

  const trimmed = rawIdentifier.trim();

  if (trimmed.includes('@')) {
    return { type: 'email', value: normalizeEmail(trimmed) };
  }

  const digitsCount = trimmed.replace(/\D/g, '').length;
  if (/^[+\d\s()-]+$/.test(trimmed) && digitsCount >= 10) {
    return { type: 'phone', value: normalizePhone(trimmed) };
  }

  return { type: 'code', value: trimmed.toUpperCase() };
};
