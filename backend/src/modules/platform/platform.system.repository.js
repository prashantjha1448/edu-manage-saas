import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { insertPlatformAuditLogTx } from './platform.onboarding.repository.js';

export const computeGstBreakdown = ({
  amountPaise,
  gstRateBps = 1800,
  schoolState = '',
  platformState = 'Bihar',
} = {}) => {
  const total = Math.max(0, Math.round(Number(amountPaise || 0)));
  const rateBps = Math.max(0, Math.round(Number(gstRateBps || 0)));
  if (total === 0 || rateBps === 0) {
    return {
      taxableAmountPaise: total,
      gstRateBps: rateBps,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
    };
  }

  const taxableAmountPaise = Math.round((total * 10000) / (10000 + rateBps));
  const gstTotal = total - taxableAmountPaise;
  const sState = String(schoolState || '').trim().toLowerCase();
  const pState = String(platformState || '').trim().toLowerCase();
  const intraState = Boolean(sState && pState && sState === pState);

  if (intraState) {
    const cgstPaise = Math.floor(gstTotal / 2);
    const sgstPaise = gstTotal - cgstPaise;
    return {
      taxableAmountPaise,
      gstRateBps: rateBps,
      cgstPaise,
      sgstPaise,
      igstPaise: 0,
    };
  }

  return {
    taxableAmountPaise,
    gstRateBps: rateBps,
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: gstTotal,
  };
};

export const listPlatformStaff = async (db = pool) => {
  const { rows } = await db.query(
    `SELECT pa.id, pa.name, pa.email, pa.role, pa.totp_enabled,
            (pa.totp_secret IS NOT NULL) AS totp_configured,
            pa.is_active, pa.last_login_at, pa.created_at,
            cb.name AS created_by_name
     FROM platform_admins pa
     LEFT JOIN platform_admins cb ON cb.id = pa.created_by
     ORDER BY
       CASE pa.role
         WHEN 'owner' THEN 0
         WHEN 'super_admin' THEN 1
         WHEN 'verification_manager' THEN 2
         WHEN 'billing_manager' THEN 3
         WHEN 'support_manager' THEN 4
         ELSE 5
       END,
       pa.id ASC`
  );
  return rows;
};

export const createPlatformStaffTx = async ({
  name,
  email,
  passwordHash,
  role,
  createdByAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const normalizedEmail = email.trim().toLowerCase();

    const dup = await client.query(
      `SELECT id FROM platform_admins WHERE LOWER(email) = $1 LIMIT 1`,
      [normalizedEmail]
    );
    if (dup.rows[0]) {
      throw new ApiError(409, 'A platform staff account with this email already exists');
    }

    const { rows } = await client.query(
      `INSERT INTO platform_admins (
         name, email, password_hash, role, totp_secret, totp_enabled, is_active, created_by
       )
       VALUES ($1, $2, $3, $4, NULL, TRUE, TRUE, $5)
       RETURNING id, name, email, role, totp_enabled, is_active, created_at`,
      [name.trim(), normalizedEmail, passwordHash, role, createdByAdminId]
    );
    const created = rows[0];

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: createdByAdminId,
      entityType: 'platform_admin',
      entityId: created.id,
      action: 'platform.staff_created',
      reason: `Created ${role} staff account (${normalizedEmail})`,
      afterState: { id: created.id, email: created.email, role: created.role },
      ipAddress,
    });

    await client.query('COMMIT');
    return created;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const updatePlatformStaffTx = async ({
  targetAdminId,
  actorAdminId,
  role,
  isActive,
  reason,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT id, name, email, role, is_active
       FROM platform_admins
       WHERE id = $1
       FOR UPDATE`,
      [targetAdminId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new ApiError(404, 'Platform staff account not found');
    }

    if (Number(targetAdminId) === Number(actorAdminId) && isActive === false) {
      throw new ApiError(400, 'You cannot deactivate your own active platform session account');
    }
    if (
      Number(targetAdminId) === Number(actorAdminId) &&
      role &&
      role !== existing.role
    ) {
      throw new ApiError(400, 'You cannot change your own platform role');
    }

    const nextRole = role ?? existing.role;
    const nextActive = isActive ?? existing.is_active;

    if (existing.role === 'owner' && (nextRole !== 'owner' || !nextActive)) {
      const ownersRes = await client.query(
        `SELECT COUNT(*)::int AS cnt
         FROM platform_admins
         WHERE role = 'owner' AND is_active = TRUE AND id <> $1`,
        [targetAdminId]
      );
      if ((ownersRes.rows[0]?.cnt || 0) < 1) {
        throw new ApiError(409, 'At least one active Platform Owner must remain active');
      }
    }

    const { rows } = await client.query(
      `UPDATE platform_admins
       SET role = $2,
           is_active = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, email, role, totp_enabled, is_active, last_login_at`,
      [targetAdminId, nextRole, nextActive]
    );

    if (!nextActive || nextRole !== existing.role) {
      await client.query(
        `UPDATE platform_refresh_tokens
         SET revoked_at = NOW()
         WHERE platform_admin_id = $1 AND revoked_at IS NULL`,
        [targetAdminId]
      );
    }

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: actorAdminId,
      entityType: 'platform_admin',
      entityId: targetAdminId,
      action: 'platform.staff_updated',
      reason,
      beforeState: { role: existing.role, isActive: existing.is_active },
      afterState: { role: nextRole, isActive: nextActive },
      ipAddress,
    });

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const resetPlatformStaff2faTx = async ({
  targetAdminId,
  actorAdminId,
  reason,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `UPDATE platform_admins
       SET totp_secret = NULL,
           totp_enabled = TRUE,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, email, role`,
      [targetAdminId]
    );
    if (!res.rows[0]) {
      throw new ApiError(404, 'Platform staff account not found');
    }

    const revRes = await client.query(
      `UPDATE platform_refresh_tokens
       SET revoked_at = NOW()
       WHERE platform_admin_id = $1 AND revoked_at IS NULL
       RETURNING id`,
      [targetAdminId]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: actorAdminId,
      entityType: 'platform_admin',
      entityId: targetAdminId,
      action: 'platform.staff_2fa_reset',
      reason,
      afterState: { targetEmail: res.rows[0].email, revokedSessions: revRes.rows.length },
      ipAddress,
    });

    await client.query('COMMIT');
    return { id: targetAdminId, revokedSessions: revRes.rows.length };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const getPlatformSettings = async (db = pool) => {
  await db.query(`INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`);
  const { rows } = await db.query(
    `SELECT ps.*, pa.name AS updated_by_name
     FROM platform_settings ps
     LEFT JOIN platform_admins pa ON pa.id = ps.updated_by
     WHERE ps.id = 1`
  );
  return rows[0];
};

export const updatePlatformSettingsTx = async ({
  platformLegalName,
  platformGstin,
  platformState,
  supportEmail,
  emailFromName,
  emailFromAddress,
  otpExpiryMinutes,
  passwordMinLength,
  sessionAccessTtlMinutes,
  sessionRefreshTtlDays,
  auditRetentionDays,
  errorRetentionDays,
  maintenanceMode,
  maintenanceMessage,
  releaseFlags,
  reason,
  actorAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`);
    const beforeRes = await client.query(`SELECT * FROM platform_settings WHERE id = 1 FOR UPDATE`);
    const before = beforeRes.rows[0];

    const { rows } = await client.query(
      `UPDATE platform_settings
       SET platform_legal_name = COALESCE($1, platform_legal_name),
           platform_gstin = CASE WHEN $2 THEN $3 ELSE platform_gstin END,
           platform_state = COALESCE($4, platform_state),
           support_email = COALESCE($5, support_email),
           email_from_name = COALESCE($6, email_from_name),
           email_from_address = COALESCE($7, email_from_address),
           otp_expiry_minutes = COALESCE($8, otp_expiry_minutes),
           password_min_length = COALESCE($9, password_min_length),
           session_access_ttl_minutes = COALESCE($10, session_access_ttl_minutes),
           session_refresh_ttl_days = COALESCE($11, session_refresh_ttl_days),
           audit_retention_days = COALESCE($12, audit_retention_days),
           error_retention_days = COALESCE($13, error_retention_days),
           maintenance_mode = COALESCE($14, maintenance_mode),
           maintenance_message = CASE WHEN $15 THEN $16 ELSE maintenance_message END,
           release_flags = COALESCE($17::jsonb, release_flags),
           updated_by = $18,
           updated_at = NOW()
       WHERE id = 1
       RETURNING *`,
      [
        platformLegalName ?? null,
        platformGstin !== undefined,
        platformGstin ?? null,
        platformState ?? null,
        supportEmail ?? null,
        emailFromName ?? null,
        emailFromAddress ?? null,
        otpExpiryMinutes ?? null,
        passwordMinLength ?? null,
        sessionAccessTtlMinutes ?? null,
        sessionRefreshTtlDays ?? null,
        auditRetentionDays ?? null,
        errorRetentionDays ?? null,
        maintenanceMode ?? null,
        maintenanceMessage !== undefined,
        maintenanceMessage ?? null,
        releaseFlags ? JSON.stringify(releaseFlags) : null,
        actorAdminId,
      ]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: actorAdminId,
      entityType: 'platform_settings',
      entityId: 1,
      action: 'platform.settings_updated',
      reason,
      beforeState: {
        maintenanceMode: before.maintenance_mode,
        otpExpiryMinutes: before.otp_expiry_minutes,
        auditRetentionDays: before.audit_retention_days,
        platformGstin: before.platform_gstin,
      },
      afterState: {
        maintenanceMode: rows[0].maintenance_mode,
        otpExpiryMinutes: rows[0].otp_expiry_minutes,
        auditRetentionDays: rows[0].audit_retention_days,
        platformGstin: rows[0].platform_gstin,
      },
      ipAddress,
    });

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const getBillingInvoiceDetails = async (purchaseId, db = pool) => {
  const { rows } = await db.query(
    `SELECT sbh.*,
            s.name AS school_name, s.code AS school_code, s.address_line,
            s.city AS school_city, s.state AS school_state, s.pin_code,
            s.gstin AS current_school_gstin, s.billing_contact_name, s.billing_contact_email,
            p.code AS plan_code, p.name AS plan_name,
            pa.name AS recorded_by_name,
            rby.name AS refunded_by_name
     FROM school_billing_history sbh
     JOIN schools s ON s.id = sbh.school_id
     LEFT JOIN plans p ON p.id = sbh.plan_id
     LEFT JOIN platform_admins pa ON pa.id = sbh.recorded_by
     LEFT JOIN platform_admins rby ON rby.id = sbh.refunded_by
     WHERE sbh.id = $1
     LIMIT 1`,
    [purchaseId]
  );
  const row = rows[0];
  if (!row) {
    throw new ApiError(404, 'Billing record / invoice not found');
  }

  const settings = await getPlatformSettings(db).catch(() => null);
  const fallbackGst = computeGstBreakdown({
    amountPaise: row.amount_paise,
    gstRateBps: row.gst_rate_bps ?? 1800,
    schoolState: row.school_state,
    platformState: settings?.platform_state || 'Bihar',
  });

  return {
    ...row,
    taxable_amount_paise: row.taxable_amount_paise ?? fallbackGst.taxableAmountPaise,
    cgst_paise:
      row.cgst_paise || row.sgst_paise || row.igst_paise
        ? row.cgst_paise
        : fallbackGst.cgstPaise,
    sgst_paise:
      row.cgst_paise || row.sgst_paise || row.igst_paise
        ? row.sgst_paise
        : fallbackGst.sgstPaise,
    igst_paise:
      row.cgst_paise || row.sgst_paise || row.igst_paise
        ? row.igst_paise
        : fallbackGst.igstPaise,
    school_gstin: row.school_gstin || row.current_school_gstin || null,
    platform_gstin: row.platform_gstin || settings?.platform_gstin || null,
    platform_legal_name: settings?.platform_legal_name || 'SchoolHub Technologies Pvt. Ltd.',
    platform_state: settings?.platform_state || 'Bihar',
  };
};

export const issueBillingRefundTx = async ({
  purchaseId,
  refundAmountPaise,
  refundReference,
  reason,
  actorAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT id, school_id, invoice_number, amount_paise, payment_status, refund_amount_paise
       FROM school_billing_history
       WHERE id = $1
       FOR UPDATE`,
      [purchaseId]
    );
    const inv = existingRes.rows[0];
    if (!inv) {
      throw new ApiError(404, 'Billing record not found');
    }
    if (inv.payment_status === 'failed') {
      throw new ApiError(400, 'Cannot refund a failed payment record');
    }

    const totalPaid = Number(inv.amount_paise || 0);
    const alreadyRefunded = Number(inv.refund_amount_paise || 0);
    const remaining = totalPaid - alreadyRefunded;
    if (refundAmountPaise > remaining) {
      throw new ApiError(
        409,
        `Refund exceeds refundable balance (remaining: ${remaining} paise)`
      );
    }

    const nextRefundedTotal = alreadyRefunded + refundAmountPaise;
    const nextPaymentStatus = nextRefundedTotal >= totalPaid ? 'refunded' : inv.payment_status;

    const { rows } = await client.query(
      `UPDATE school_billing_history
       SET refund_amount_paise = $2,
           refund_reference = $3,
           refund_reason = $4,
           refunded_at = NOW(),
           refunded_by = $5,
           payment_status = $6
       WHERE id = $1
       RETURNING *`,
      [
        purchaseId,
        nextRefundedTotal,
        refundReference,
        reason,
        actorAdminId,
        nextPaymentStatus,
      ]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: actorAdminId,
      schoolId: inv.school_id,
      entityType: 'billing_invoice',
      entityId: inv.id,
      action: 'platform.billing_refund_issued',
      reason,
      beforeState: {
        paymentStatus: inv.payment_status,
        refundAmountPaise: alreadyRefunded,
      },
      afterState: {
        paymentStatus: nextPaymentStatus,
        refundAmountPaise: nextRefundedTotal,
        refundReference,
      },
      ipAddress,
    });

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const listSupportTicketMessages = async (
  ticketId,
  { includeInternal = true } = {},
  db = pool
) => {
  const ticketRes = await db.query(
    `SELECT id, ticket_code, school_id, status FROM support_tickets WHERE id = $1 LIMIT 1`,
    [ticketId]
  );
  if (!ticketRes.rows[0]) {
    throw new ApiError(404, 'Support ticket not found');
  }

  const { rows } = await db.query(
    `SELECT stm.*, pa.role AS sender_platform_role
     FROM support_ticket_messages stm
     LEFT JOIN platform_admins pa ON pa.id = stm.sender_platform_admin_id
     WHERE stm.ticket_id = $1
       ${includeInternal ? '' : 'AND stm.is_internal_note = FALSE'}
     ORDER BY stm.created_at ASC, stm.id ASC`,
    [ticketId]
  );
  return { ticket: ticketRes.rows[0], messages: rows };
};

export const addSupportTicketMessageTx = async ({
  ticketId,
  schoolId = null,
  senderType,
  senderPlatformAdminId = null,
  senderUserId = null,
  senderName,
  message,
  isInternalNote = false,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ticketRes = await client.query(
      `SELECT id, school_id, status, first_response_at
       FROM support_tickets
       WHERE id = $1
       FOR UPDATE`,
      [ticketId]
    );
    const ticket = ticketRes.rows[0];
    if (!ticket) {
      throw new ApiError(404, 'Support ticket not found');
    }
    if (schoolId && Number(ticket.school_id) !== Number(schoolId)) {
      throw new ApiError(403, 'Ticket does not belong to this school');
    }
    if (senderType === 'school_user' && isInternalNote) {
      throw new ApiError(403, 'School users cannot create internal staff notes');
    }

    const { rows } = await client.query(
      `INSERT INTO support_ticket_messages (
         ticket_id, sender_type, sender_platform_admin_id, sender_user_id,
         sender_name, message, is_internal_note
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        ticketId,
        senderType,
        senderPlatformAdminId,
        senderUserId,
        senderName,
        message.trim(),
        Boolean(isInternalNote),
      ]
    );

    if (senderType === 'platform_admin' && !isInternalNote) {
      await client.query(
        `UPDATE support_tickets
         SET first_response_at = COALESCE(first_response_at, NOW()),
             status = CASE WHEN status = 'open' THEN 'in_progress' ELSE status END,
             updated_at = NOW()
         WHERE id = $1`,
        [ticketId]
      );
    } else {
      await client.query(`UPDATE support_tickets SET updated_at = NOW() WHERE id = $1`, [ticketId]);
    }

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const listPlatformAnnouncements = async (
  { onlyActiveForSchoolId = null } = {},
  db = pool
) => {
  if (onlyActiveForSchoolId) {
    const { rows } = await db.query(
      `SELECT pa.id, pa.title, pa.body, pa.severity, pa.target_scope,
              pa.starts_at, pa.ends_at, pa.created_at
       FROM platform_announcements pa
       LEFT JOIN school_licenses sl ON sl.school_id = $1
       WHERE pa.is_published = TRUE
         AND pa.starts_at <= NOW()
         AND (pa.ends_at IS NULL OR pa.ends_at > NOW())
         AND (
           pa.target_scope = 'all_schools'
           OR (pa.target_scope = 'active_schools' AND sl.status IN ('active', 'trial', 'grace'))
           OR (pa.target_scope = 'specific_schools' AND $1 = ANY(pa.target_school_ids))
         )
       ORDER BY pa.starts_at DESC, pa.id DESC
       LIMIT 20`,
      [onlyActiveForSchoolId]
    );
    return rows;
  }

  const { rows } = await db.query(
    `SELECT pa.*, adm.name AS created_by_name
     FROM platform_announcements pa
     LEFT JOIN platform_admins adm ON adm.id = pa.created_by
     ORDER BY pa.starts_at DESC, pa.id DESC
     LIMIT 100`
  );
  return rows;
};

export const createPlatformAnnouncementTx = async ({
  title,
  body,
  severity = 'info',
  targetScope = 'all_schools',
  targetSchoolIds = [],
  startsAt = null,
  endsAt = null,
  isPublished = true,
  actorAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO platform_announcements (
         title, body, severity, target_scope, target_school_ids,
         starts_at, ends_at, is_published, created_by
       )
       VALUES ($1, $2, $3, $4, $5::int[], COALESCE($6::timestamptz, NOW()), $7::timestamptz, $8, $9)
       RETURNING *`,
      [
        title.trim(),
        body.trim(),
        severity,
        targetScope,
        targetSchoolIds,
        startsAt,
        endsAt,
        Boolean(isPublished),
        actorAdminId,
      ]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: actorAdminId,
      entityType: 'platform_announcement',
      entityId: rows[0].id,
      action: 'platform.announcement_created',
      reason: `Published "${rows[0].title}" (${severity}, ${targetScope})`,
      afterState: { severity, targetScope, isPublished: Boolean(isPublished) },
      ipAddress,
    });

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const updatePlatformAnnouncementTx = async ({
  announcementId,
  isPublished,
  endsAt,
  severity,
  reason,
  actorAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE platform_announcements
       SET is_published = COALESCE($2, is_published),
           ends_at = CASE WHEN $3 THEN $4::timestamptz ELSE ends_at END,
           severity = COALESCE($5, severity),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [announcementId, isPublished ?? null, endsAt !== undefined, endsAt ?? null, severity ?? null]
    );
    if (!rows[0]) {
      throw new ApiError(404, 'Announcement not found');
    }

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: actorAdminId,
      entityType: 'platform_announcement',
      entityId: announcementId,
      action: 'platform.announcement_updated',
      reason,
      afterState: { isPublished: rows[0].is_published, severity: rows[0].severity },
      ipAddress,
    });

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const getSecurityAuditOverview = async (
  { schoolId = null, action = null, limit = 50 } = {},
  db = pool
) => {
  const clauses = [];
  const params = [];
  if (schoolId) {
    params.push(schoolId);
    clauses.push(`pal.school_id = $${params.length}`);
  }
  if (action) {
    params.push(action.trim());
    clauses.push(`pal.action = $${params.length}`);
  }
  params.push(limit);
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  const [auditRes, recoveryRes, statsRes, sessionsRes] = await Promise.all([
    db.query(
      `SELECT pal.id, pal.actor_platform_admin_id, pal.school_id, pal.inquiry_id,
              pal.entity_type, pal.entity_id, pal.action, pal.reason,
              pal.before_state, pal.after_state, pal.ip_address, pal.created_at,
              pa.name AS actor_name, pa.email AS actor_email, pa.role AS actor_role,
              s.name AS school_name, s.code AS school_code
       FROM platform_audit_logs pal
       LEFT JOIN platform_admins pa ON pa.id = pal.actor_platform_admin_id
       LEFT JOIN schools s ON s.id = pal.school_id
       ${where}
       ORDER BY pal.created_at DESC
       LIMIT $${params.length}`,
      params
    ),
    db.query(
      `SELECT l.id, l.school_id, l.event_type, l.verification_method,
              l.reason, l.revoked_sessions_count, l.warning_fewer_than_two_admins,
              l.created_at, s.name AS school_name, s.code AS school_code,
              pa.name AS performed_by_name, tu.name AS to_user_name
       FROM admin_recovery_and_transfer_logs l
       JOIN schools s ON s.id = l.school_id
       LEFT JOIN platform_admins pa ON pa.id = l.performed_by_platform_admin_id
       LEFT JOIN users tu ON tu.id = l.to_user_id
       ORDER BY l.created_at DESC
       LIMIT 30`
    ),
    db.query(
      `SELECT
         (SELECT COUNT(*)::int FROM platform_admins WHERE is_active = TRUE) AS active_staff_count,
         (SELECT COUNT(*)::int FROM platform_admins WHERE is_active = TRUE AND totp_secret IS NOT NULL) AS totp_configured_count,
         (SELECT COUNT(*)::int FROM platform_refresh_tokens WHERE revoked_at IS NULL AND expires_at > NOW()) AS active_platform_sessions_count,
         (SELECT COUNT(*)::int FROM users WHERE totp_enabled = TRUE) AS school_admins_2fa_enabled_count,
         (SELECT COUNT(*)::int FROM error_events WHERE status_code >= 500 AND created_at > NOW() - INTERVAL '24 hours') AS crashes_24h_count`
    ),
    db.query(
      `SELECT prt.id, prt.platform_admin_id, pa.name, pa.email, pa.role,
              prt.user_agent, prt.ip_address, prt.expires_at, prt.created_at
       FROM platform_refresh_tokens prt
       JOIN platform_admins pa ON pa.id = prt.platform_admin_id
       WHERE prt.revoked_at IS NULL AND prt.expires_at > NOW()
       ORDER BY prt.created_at DESC
       LIMIT 25`
    ),
  ]);

  return {
    summary: {
      ...(statsRes.rows[0] || {}),
      nodeEnv: process.env.NODE_ENV || 'development',
      devBypassAllowed:
        process.env.NODE_ENV !== 'production' &&
        process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS === 'true',
    },
    platformAuditLogs: auditRes.rows,
    adminRecoveryLogs: recoveryRes.rows,
    activePlatformSessions: sessionsRes.rows,
  };
};
