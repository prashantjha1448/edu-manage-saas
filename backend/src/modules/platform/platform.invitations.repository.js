import crypto from 'crypto';
import { pool } from '../../config/db.js';
import { assertSchoolSeatLimitTx } from '../../middlewares/license.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateTotpSecret } from '../../utils/totp.js';
import { recordAuditLog } from '../audit/audit.repository.js';
import { insertPlatformAuditLogTx } from './platform.onboarding.repository.js';

export const INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

export const hashSha256Token = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');

export const generateCryptographicInviteToken = () => {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSha256Token(rawToken);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
  return { rawToken, tokenHash, expiresAt };
};

export const createInviteInTx = async (
  client,
  {
    schoolId,
    invitedUserId = null,
    name,
    email,
    phone = null,
    designation = 'School Administrator',
    isPrimaryAdmin = false,
    invitedByAdminId = null,
    ipAddress = null,
  }
) => {
  const normalizedEmail = email.trim().toLowerCase();
  const { rawToken, tokenHash, expiresAt } = generateCryptographicInviteToken();

  // Revoke previous active invitations for the same school + email
  await client.query(
    `UPDATE school_admin_invitations
     SET revoked_at = NOW()
     WHERE school_id = $1
       AND LOWER(email) = $2
       AND consumed_at IS NULL
       AND revoked_at IS NULL`,
    [schoolId, normalizedEmail]
  );

  const { rows } = await client.query(
    `INSERT INTO school_admin_invitations (
       school_id, invited_user_id, name, email, phone, designation,
       is_primary_admin, token_hash, expires_at, invited_by_admin_id
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id, school_id, invited_user_id, name, email, phone, designation,
               is_primary_admin, expires_at, created_at`,
    [
      schoolId,
      invitedUserId,
      name.trim(),
      normalizedEmail,
      phone || null,
      designation.trim(),
      Boolean(isPrimaryAdmin),
      tokenHash,
      expiresAt.toISOString(),
      invitedByAdminId,
    ]
  );

  await client.query(
    `INSERT INTO admin_recovery_and_transfer_logs (
       school_id, event_type, to_user_id, performed_by_platform_admin_id,
       verification_method, reason, ip_address
     )
     VALUES ($1, 'invite_sent', $2, $3, '48h_sha256_invite', $4, $5)`,
    [
      schoolId,
      invitedUserId,
      invitedByAdminId,
      `Issued 48h single-use admin invite to ${normalizedEmail} (${designation})`,
      ipAddress,
    ]
  );

  return {
    invitation: rows[0],
    rawToken,
  };
};

export const issueSchoolAdminInviteTx = async ({
  schoolId,
  name,
  email,
  phone = null,
  designation = 'School Administrator',
  isPrimaryAdmin = false,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const sch = await client.query(`SELECT id, name, code FROM schools WHERE id = $1 FOR UPDATE`, [
      schoolId,
    ]);
    if (!sch.rows[0]) {
      throw new ApiError(404, 'School not found');
    }

    const normalizedEmail = email.trim().toLowerCase();
    let userRow = (
      await client.query(
        `SELECT id, name, email, phone, password_hash, totp_secret, totp_enabled
         FROM users
         WHERE LOWER(email) = $1
         LIMIT 1`,
        [normalizedEmail]
      )
    ).rows[0];

    await assertSchoolSeatLimitTx(client, {
      schoolId,
      seatType: 'admin',
      targetUserId: userRow?.id || null,
    });

    if (!userRow) {
      const secret = generateTotpSecret();
      const inserted = await client.query(
        `INSERT INTO users (
           name, email, phone, password_hash, totp_secret, totp_enabled,
           must_setup_2fa, onboarding_status, is_active
         )
         VALUES ($1, $2, $3, NULL, $4, FALSE, TRUE, 'invited', TRUE)
         RETURNING id, name, email, phone`,
        [name.trim(), normalizedEmail, phone || null, secret]
      );
      userRow = inserted.rows[0];
    } else if (!userRow.totp_secret) {
      const secret = generateTotpSecret();
      await client.query(
        `UPDATE users SET totp_secret = $2, must_setup_2fa = TRUE WHERE id = $1`,
        [userRow.id, secret]
      );
    }

    await client.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES ($1, $2, 'admin', TRUE)
       ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
      [userRow.id, schoolId]
    );

    const { invitation, rawToken } = await createInviteInTx(client, {
      schoolId,
      invitedUserId: userRow.id,
      name,
      email: normalizedEmail,
      phone,
      designation,
      isPrimaryAdmin,
      invitedByAdminId: platformAdminId,
      ipAddress,
    });

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      schoolId,
      entityType: 'school_admin_invitation',
      entityId: invitation.id,
      action: 'platform.admin_invite_issued',
      reason: `Issued 48h passwordless invitation to ${normalizedEmail}`,
      afterState: {
        invitationId: invitation.id,
        email: normalizedEmail,
        designation,
        expiresAt: invitation.expires_at,
      },
      ipAddress,
    });

    const activeRes = await client.query(
      `SELECT COUNT(*)::int AS cnt
       FROM user_school_roles
       WHERE school_id = $1 AND role = 'admin' AND is_active = TRUE`,
      [schoolId]
    );

    await client.query('COMMIT');
    return {
      school: sch.rows[0],
      invitation,
      inviteToken: rawToken,
      activeAdminsCount: activeRes.rows[0]?.cnt || 0,
      warningFewerThanTwoAdmins: (activeRes.rows[0]?.cnt || 0) < 2,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const revokeSchoolAdminInviteTx = async ({
  schoolId,
  invitationId,
  reason = 'Revoked by platform administrator',
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE school_admin_invitations
       SET revoked_at = NOW()
       WHERE id = $1 AND school_id = $2 AND consumed_at IS NULL AND revoked_at IS NULL
       RETURNING id, school_id, invited_user_id, email, revoked_at`,
      [invitationId, schoolId]
    );
    const inv = rows[0];
    if (!inv) {
      throw new ApiError(404, 'Active invitation not found');
    }

    await client.query(
      `INSERT INTO admin_recovery_and_transfer_logs (
         school_id, event_type, to_user_id, performed_by_platform_admin_id, reason, ip_address
       )
       VALUES ($1, 'invite_revoked', $2, $3, $4, $5)`,
      [schoolId, inv.invited_user_id, platformAdminId, reason, ipAddress]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      schoolId,
      entityType: 'school_admin_invitation',
      entityId: invitationId,
      action: 'platform.admin_invite_revoked',
      reason,
      afterState: inv,
      ipAddress,
    });

    await client.query('COMMIT');
    return inv;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findSchoolAdminGovernanceOverview = async (schoolId) => {
  const schRes = await pool.query(
    `SELECT id, name, code, primary_admin_user_id FROM schools WHERE id = $1 LIMIT 1`,
    [schoolId]
  );
  const school = schRes.rows[0];
  if (!school) {
    throw new ApiError(404, 'School not found');
  }

  const [adminsRes, invitesRes, logsRes] = await Promise.all([
    pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.is_active,
              u.totp_enabled, u.must_setup_2fa, u.onboarding_status, u.activated_at,
              (u.password_hash IS NOT NULL) AS password_set,
              usr.created_at AS assigned_at,
              (s.primary_admin_user_id = u.id) AS is_primary_admin
       FROM user_school_roles usr
       JOIN users u ON u.id = usr.user_id
       JOIN schools s ON s.id = usr.school_id
       WHERE usr.school_id = $1 AND usr.role = 'admin'
       ORDER BY (s.primary_admin_user_id = u.id) DESC, usr.created_at ASC`,
      [schoolId]
    ),
    pool.query(
      `SELECT sai.id, sai.school_id, sai.invited_user_id, sai.name, sai.email, sai.phone,
              sai.designation, sai.is_primary_admin, sai.expires_at, sai.consumed_at,
              sai.revoked_at, sai.created_at, pa.name AS invited_by_name
       FROM school_admin_invitations sai
       LEFT JOIN platform_admins pa ON pa.id = sai.invited_by_admin_id
       WHERE sai.school_id = $1
       ORDER BY sai.created_at DESC
       LIMIT 50`,
      [schoolId]
    ),
    pool.query(
      `SELECT l.*, fu.name AS from_user_name, fu.email AS from_user_email,
              tu.name AS to_user_name, tu.email AS to_user_email,
              pa.name AS performed_by_name
       FROM admin_recovery_and_transfer_logs l
       LEFT JOIN users fu ON fu.id = l.from_user_id
       LEFT JOIN users tu ON tu.id = l.to_user_id
       LEFT JOIN platform_admins pa ON pa.id = l.performed_by_platform_admin_id
       WHERE l.school_id = $1
       ORDER BY l.created_at DESC
       LIMIT 50`,
      [schoolId]
    ),
  ]);

  const activeAdminsCount = adminsRes.rows.filter((a) => a.is_active).length;

  return {
    school,
    admins: adminsRes.rows,
    invitations: invitesRes.rows,
    logs: logsRes.rows,
    activeAdminsCount,
    warningFewerThanTwoAdmins: activeAdminsCount < 2,
  };
};

export const transferPrimaryAdminTx = async ({
  schoolId,
  toUserId,
  revokePreviousAdminSessions = true,
  reason,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const schRes = await client.query(
      `SELECT id, name, code, primary_admin_user_id FROM schools WHERE id = $1 FOR UPDATE`,
      [schoolId]
    );
    const school = schRes.rows[0];
    if (!school) {
      throw new ApiError(404, 'School not found');
    }

    const fromUserId = school.primary_admin_user_id || null;
    if (fromUserId && Number(fromUserId) === Number(toUserId)) {
      throw new ApiError(400, 'Selected user is already the primary administrator');
    }

    const targetRes = await client.query(
      `SELECT u.id, u.name, u.email, u.is_active, u.onboarding_status
       FROM user_school_roles usr
       JOIN users u ON u.id = usr.user_id
       WHERE usr.school_id = $1 AND usr.user_id = $2 AND usr.role = 'admin' AND usr.is_active = TRUE
       LIMIT 1`,
      [schoolId, toUserId]
    );
    const targetAdmin = targetRes.rows[0];
    if (!targetAdmin || !targetAdmin.is_active) {
      throw new ApiError(404, 'Target user is not an active administrator for this school');
    }

    await client.query(
      `UPDATE schools SET primary_admin_user_id = $2, updated_at = NOW() WHERE id = $1`,
      [schoolId, toUserId]
    );

    let revokedCount = 0;
    if (fromUserId && revokePreviousAdminSessions) {
      const revRes = await client.query(
        `UPDATE refresh_tokens
         SET revoked_at = NOW()
         WHERE user_id = $1 AND revoked_at IS NULL
         RETURNING id`,
        [fromUserId]
      );
      revokedCount = revRes.rows.length;
    }

    const activeCountRes = await client.query(
      `SELECT COUNT(*)::int AS cnt
       FROM user_school_roles
       WHERE school_id = $1 AND role = 'admin' AND is_active = TRUE`,
      [schoolId]
    );
    const activeCount = activeCountRes.rows[0]?.cnt || 0;
    const warningFewer = activeCount < 2;

    await client.query(
      `INSERT INTO admin_recovery_and_transfer_logs (
         school_id, event_type, from_user_id, to_user_id, performed_by_platform_admin_id,
         verification_method, reason, revoked_sessions_count, warning_fewer_than_two_admins, ip_address
       )
       VALUES ($1, 'primary_admin_transferred', $2, $3, $4, 'platform_owner_verified', $5, $6, $7, $8)`,
      [
        schoolId,
        fromUserId,
        toUserId,
        platformAdminId,
        reason,
        revokedCount,
        warningFewer,
        ipAddress,
      ]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      schoolId,
      entityType: 'school',
      entityId: schoolId,
      action: 'platform.primary_admin_transferred',
      reason,
      beforeState: { primaryAdminUserId: fromUserId },
      afterState: {
        primaryAdminUserId: toUserId,
        revokedSessionsCount: revokedCount,
        warningFewerThanTwoAdmins: warningFewer,
      },
      ipAddress,
    });

    await recordAuditLog(
      {
        schoolId,
        actorUserId: null,
        entityType: 'school',
        entityId: schoolId,
        action: 'platform.primary_admin_transferred',
        metadata: {
          platformAdminId,
          fromUserId,
          toUserId,
          revokedSessionsCount: revokedCount,
          reason,
        },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      schoolId: Number(schoolId),
      fromUserId,
      toUserId: Number(toUserId),
      revokedSessionsCount: revokedCount,
      activeAdminsCount: activeCount,
      warningFewerThanTwoAdmins: warningFewer,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const recoverSchoolAdmin2faTx = async ({
  schoolId,
  userId,
  verificationMethod,
  reason,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const memberRes = await client.query(
      `SELECT u.id, u.email, u.name
       FROM user_school_roles usr
       JOIN users u ON u.id = usr.user_id
       WHERE usr.school_id = $1 AND usr.user_id = $2 AND usr.role = 'admin' AND usr.is_active = TRUE
       LIMIT 1`,
      [schoolId, userId]
    );
    if (!memberRes.rows[0]) {
      throw new ApiError(404, 'Active school admin not found for this school');
    }

    await client.query(
      `UPDATE users
       SET totp_secret = NULL,
           totp_enabled = FALSE,
           must_setup_2fa = TRUE,
           onboarding_status = 'recovery_pending'
       WHERE id = $1`,
      [userId]
    );

    const revRes = await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW()
       WHERE user_id = $1 AND revoked_at IS NULL
       RETURNING id`,
      [userId]
    );
    const revokedCount = revRes.rows.length;

    await client.query(
      `INSERT INTO admin_recovery_and_transfer_logs (
         school_id, event_type, to_user_id, performed_by_platform_admin_id,
         verification_method, reason, revoked_sessions_count, ip_address
       )
       VALUES ($1, '2fa_recovery_approved', $2, $3, $4, $5, $6, $7)`,
      [schoolId, userId, platformAdminId, verificationMethod, reason, revokedCount, ipAddress]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      schoolId,
      entityType: 'user',
      entityId: userId,
      action: 'platform.admin_2fa_recovered',
      reason,
      afterState: {
        userId,
        verificationMethod,
        mustSetup2fa: true,
        revokedSessionsCount: revokedCount,
      },
      ipAddress,
    });

    await client.query('COMMIT');
    return {
      userId: Number(userId),
      mustSetup2fa: true,
      revokedSessionsCount: revokedCount,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
