import { pool } from '../../config/db.js';

export const createOtpRecord = async ({ identifier, purpose, otpHash, expiresAt }) => {
  const { rows } = await pool.query(
    `INSERT INTO otp_verifications (identifier, purpose, otp_hash, expires_at)
     VALUES ($1, $2, $3, $4)
     RETURNING id, expires_at`,
    [identifier, purpose, otpHash, expiresAt]
  );
  return rows[0];
};

export const findLatestActiveOtp = async (identifier, purpose) => {
  const { rows } = await pool.query(
    `SELECT id, otp_hash, attempts, expires_at, consumed_at
     FROM otp_verifications
     WHERE identifier = $1 AND purpose = $2 AND consumed_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1`,
    [identifier, purpose]
  );
  return rows[0] || null;
};

export const incrementOtpAttempts = async (id) => {
  await pool.query(
    `UPDATE otp_verifications
     SET attempts = attempts + 1
     WHERE id = $1`,
    [id]
  );
};

export const consumeOtpRecord = async (id, client = pool) => {
  const { rowCount } = await client.query(
    `UPDATE otp_verifications
     SET consumed_at = NOW()
     WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW()`,
    [id]
  );
  return rowCount === 1;
};
