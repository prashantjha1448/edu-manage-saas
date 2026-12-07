import crypto from 'crypto';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { sendOtpEmail } from '../../utils/mailer.js';
import { sendOtpSms } from '../../utils/sms.js';
import {
  consumeOtpRecord,
  createOtpRecord,
  findLatestActiveOtp,
  incrementOtpAttempts,
} from './otp.repository.js';

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

export const hashOtp = (otp) =>
  crypto.createHash('sha256').update(String(otp)).digest('hex');

const timingSafeEqualHex = (a, b) => {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

export const issueOtp = async (
  { identifier, purpose, recipientName = 'User', deliveryEmail = null },
  deps = {}
) => {
  const otp = String(crypto.randomInt(100000, 1000000));
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await (deps.createOtpRecord || createOtpRecord)({
    identifier,
    purpose,
    otpHash: hashOtp(otp),
    expiresAt,
  });

  const targetEmail =
    deliveryEmail && String(deliveryEmail).includes('@')
      ? String(deliveryEmail).trim()
      : String(identifier || '').includes('@')
        ? String(identifier).trim()
        : null;

  let emailDelivery = { sent: false, mode: targetEmail ? 'console' : 'not_applicable' };
  if (targetEmail) {
    try {
      emailDelivery = await (deps.sendOtpEmail || sendOtpEmail)({
        to: targetEmail,
        otp,
        purpose,
        expiresMinutes: Math.round(OTP_TTL_MS / 60000),
        recipientName,
      });
    } catch (err) {
      logger.warn('[OTP] Email delivery failed', {
        purpose,
        error: err.message,
      });
      if (process.env.NODE_ENV === 'production') {
        throw new ApiError(502, 'Could not deliver verification OTP email');
      }
      emailDelivery = { sent: false, mode: 'error', error: err.message };
    }
  }

  let smsDelivery = { sent: false, mode: 'not_applicable' };
  const phoneTarget =
    !targetEmail && /^\+?\d{10,15}$/.test(String(identifier || '').replace(/[\s-]/g, ''))
      ? String(identifier).trim()
      : null;

  if (phoneTarget) {
    try {
      smsDelivery = await (deps.sendOtpSms || sendOtpSms)({
        to: phoneTarget,
        otp,
        purpose,
        expiresMinutes: Math.round(OTP_TTL_MS / 60000),
      });
    } catch (err) {
      logger.warn('[OTP] SMS delivery failed', {
        purpose,
        error: err.message,
      });
      if (process.env.NODE_ENV === 'production') {
        throw new ApiError(502, 'Could not deliver verification OTP SMS');
      }
      smsDelivery = { sent: false, mode: 'error', error: err.message };
    }
  }

  return {
    expiresInSeconds: OTP_TTL_MS / 1000,
    emailDelivery,
    smsDelivery,
    ...(process.env.NODE_ENV !== 'production' && { devOtp: otp }),
  };
};

export const verifyOtpBeforeConsume = async ({ identifier, purpose, otp }) => {
  const record = await findLatestActiveOtp(identifier, purpose);
  if (!record) {
    throw new ApiError(400, 'OTP not found or already used');
  }

  if (new Date(record.expires_at) <= new Date()) {
    throw new ApiError(400, 'OTP has expired');
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    throw new ApiError(429, 'Maximum OTP verification attempts exceeded');
  }

  const isMatch = timingSafeEqualHex(record.otp_hash, hashOtp(otp));
  if (!isMatch) {
    await incrementOtpAttempts(record.id);
    throw new ApiError(400, 'Invalid OTP');
  }

  return record.id;
};

export const consumeVerifiedOtp = async (otpId, client) => {
  const consumed = await consumeOtpRecord(otpId, client);
  if (!consumed) {
    throw new ApiError(409, 'OTP was already used or expired');
  }
};
