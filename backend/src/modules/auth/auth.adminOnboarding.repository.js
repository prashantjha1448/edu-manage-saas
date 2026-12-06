import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';

export const findActiveInvitationByHash = async (tokenHash) => {
  const { rows } = await pool.query(
    `SELECT sai.id, sai.school_id, sai.invited_user_id, sai.name, sai.email, sai.phone,
            sai.designation, sai.is_primary_admin, sai.expires_at, sai.consumed_at, sai.revoked_at,
            s.name AS school_name, s.code AS school_code,
            u.totp_secret, u.totp_enabled, u.onboarding_status
     FROM school_admin_invitations sai
     JOIN schools s ON s.id = sai.school_id
     LEFT JOIN users u ON u.id = sai.invited_user_id
     WHERE sai.token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );
  return rows[0] || null;
};

export const ensureInviteTotpSecretTx = async ({ userId, totpSecret }) => {
  const { rows } = await pool.query(
    `UPDATE users
     SET totp_secret = COALESCE(totp_secret, $2),
         must_setup_2fa = TRUE
     WHERE id = $1
     RETURNING id, totp_secret`,
    [userId, totpSecret]
  );
  return rows[0] || null;
};

export const acceptSchoolAdminInviteTx = async ({
  tokenHash,
  passwordHash,
  verifyTotpFn,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const invRes = await client.query(
      `SELECT sai.*, s.name AS school_name, s.code AS school_code
       FROM school_admin_invitations sai
       JOIN schools s ON s.id = sai.school_id
       WHERE sai.token_hash = $1
       FOR UPDATE OF sai`,
      [tokenHash]
    );
    const invite = invRes.rows[0];
    if (!invite) {
      throw new ApiError(404, 'Invitation link is invalid');
    }
    if (invite.revoked_at) {
      throw new ApiError(410, 'This administrator invitation has been revoked');
    }
    if (invite.consumed_at) {
      throw new ApiError(409, 'This single-use administrator invitation has already been used');
    }
    if (new Date(invite.expires_at) <= new Date()) {
      throw new ApiError(410, 'This 48-hour invitation has expired. Request a new invitation.');
    }

    let user = null;
    if (invite.invited_user_id) {
      user = (
        await client.query(`SELECT * FROM users WHERE id = $1 FOR UPDATE`, [invite.invited_user_id])
      ).rows[0];
    } else {
      user = (
        await client.query(`SELECT * FROM users WHERE LOWER(email) = $1 FOR UPDATE`, [
          invite.email.toLowerCase(),
        ])
      ).rows[0];
    }

    if (!user || !user.totp_secret) {
      throw new ApiError(400, 'Load the invitation details first to initialize your authenticator key');
    }

    const totpValid = verifyTotpFn(user.totp_secret);
    if (!totpValid) {
      throw new ApiError(401, 'Invalid 6-digit TOTP authenticator code');
    }

    const updatedUserRes = await client.query(
      `UPDATE users
       SET password_hash = $2,
           totp_enabled = TRUE,
           must_setup_2fa = FALSE,
           onboarding_status = 'active',
           activated_at = COALESCE(activated_at, NOW()),
           is_active = TRUE
       WHERE id = $1
       RETURNING id, name, email, phone, is_active, totp_enabled, must_setup_2fa, onboarding_status`,
      [user.id, passwordHash]
    );
    const updatedUser = updatedUserRes.rows[0];

    await client.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES ($1, $2, 'admin', TRUE)
       ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
      [updatedUser.id, invite.school_id]
    );

    if (invite.is_primary_admin) {
      await client.query(
        `UPDATE schools SET primary_admin_user_id = $2, updated_at = NOW() WHERE id = $1`,
        [invite.school_id, updatedUser.id]
      );
    }

    await client.query(
      `UPDATE school_admin_invitations
       SET consumed_at = NOW(), invited_user_id = $2
       WHERE id = $1`,
      [invite.id, updatedUser.id]
    );

    await client.query(
      `INSERT INTO admin_recovery_and_transfer_logs (
         school_id, event_type, to_user_id, verification_method, reason, ip_address
       )
       VALUES ($1, 'invite_accepted', $2, 'totp_authenticator_verified', $3, $4)`,
      [
        invite.school_id,
        updatedUser.id,
        `Admin ${updatedUser.email} completed password creation and mandatory TOTP activation`,
        ipAddress,
      ]
    );

    await recordAuditLog(
      {
        schoolId: invite.school_id,
        actorUserId: updatedUser.id,
        entityType: 'user',
        entityId: updatedUser.id,
        action: 'auth.admin_invite_accepted',
        metadata: {
          invitationId: invite.id,
          designation: invite.designation,
          totpActivated: true,
        },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      user: updatedUser,
      schoolId: invite.school_id,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const savePasswordResetTokenTx = async ({
  userId,
  tokenHash,
  expiresAt,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE users
       SET password_reset_token_hash = $2,
           password_reset_expires_at = $3
       WHERE id = $1`,
      [userId, tokenHash, expiresAt]
    );

    const adminSchools = await client.query(
      `SELECT school_id FROM user_school_roles WHERE user_id = $1 AND role = 'admin' AND is_active = TRUE`,
      [userId]
    );
    for (const row of adminSchools.rows) {
      await client.query(
        `INSERT INTO admin_recovery_and_transfer_logs (
           school_id, event_type, to_user_id, verification_method, reason, ip_address
         )
         VALUES ($1, 'password_reset_requested', $2, 'email_reset_token', 'Self-service password reset requested', $3)`,
        [row.school_id, userId, ipAddress]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const consumePasswordResetTokenTx = async ({
  tokenHash,
  passwordHash,
  totpCode = null,
  verifyTotpFn,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, email, totp_enabled, totp_secret, password_reset_expires_at
       FROM users
       WHERE password_reset_token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );
    const user = rows[0];
    if (!user) {
      throw new ApiError(400, 'Password reset token is invalid');
    }
    if (
      !user.password_reset_expires_at ||
      new Date(user.password_reset_expires_at) <= new Date()
    ) {
      throw new ApiError(410, 'Password reset token has expired');
    }

    if (user.totp_enabled && user.totp_secret) {
      if (!totpCode || !verifyTotpFn(user.totp_secret, totpCode)) {
        throw new ApiError(401, 'Valid 6-digit TOTP authenticator code is required for password reset');
      }
    }

    await client.query(
      `UPDATE users
       SET password_hash = $2,
           password_reset_token_hash = NULL,
           password_reset_expires_at = NULL
       WHERE id = $1`,
      [user.id, passwordHash]
    );

    const revRes = await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW()
       WHERE user_id = $1 AND revoked_at IS NULL
       RETURNING id`,
      [user.id]
    );

    const adminSchools = await client.query(
      `SELECT school_id FROM user_school_roles WHERE user_id = $1 AND role = 'admin' AND is_active = TRUE`,
      [user.id]
    );
    for (const row of adminSchools.rows) {
      await client.query(
        `INSERT INTO admin_recovery_and_transfer_logs (
           school_id, event_type, to_user_id, verification_method, reason, revoked_sessions_count, ip_address
         )
         VALUES ($1, 'password_reset_completed', $2, $3, 'Password reset completed & all sessions revoked', $4, $5)`,
        [
          row.school_id,
          user.id,
          user.totp_enabled ? 'email_reset_plus_totp' : 'email_reset_token',
          revRes.rows.length,
          ipAddress,
        ]
      );
    }

    await client.query('COMMIT');
    return { userId: user.id, revokedSessionsCount: revRes.rows.length };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
