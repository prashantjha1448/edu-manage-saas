import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import {
  ensureSchoolRbacSeeded,
  requireAnyPermission,
  resolveUserRbacContext,
} from '../../middlewares/rbac.middleware.js';
import { writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });

const createStaffAccountSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email(),
    mobile: z.string().trim().min(10).max(20),
    employeeId: z.string().trim().min(2).max(40),
    departmentId: z.coerce.number().int().positive().nullable().optional(),
    roleIds: z.array(z.coerce.number().int().positive()).min(1).max(10),
  })
  .strict();

const suspendSchema = z.object({
  reason: z.string().trim().max(400).optional().nullable(),
});

const assertUserMemberOfSchool = async (userId, schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.email, u.phone, u.employee_code, u.is_active,
            u.account_status, u.onboarding_status, u.last_login_at, u.last_login_ip,
            u.suspended_at, u.suspended_reason, u.created_at, u.password_hash IS NOT NULL AS has_password
     FROM users u
     WHERE u.id = $1
       AND (
         u.primary_school_id = $2
         OR EXISTS (SELECT 1 FROM user_school_roles usr WHERE usr.user_id = u.id AND usr.school_id = $2)
         OR EXISTS (SELECT 1 FROM user_school_role_assignments usra WHERE usra.user_id = u.id AND usra.school_id = $2)
         OR EXISTS (SELECT 1 FROM teachers t WHERE t.user_id = u.id AND t.school_id = $2)
         OR EXISTS (SELECT 1 FROM staff sf WHERE sf.user_id = u.id AND sf.school_id = $2)
       )
     LIMIT 1`,
    [userId, schoolId]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Staff account not found in this school');
  }
  return rows[0];
};

const fetchUserRolesAndDeptsInSchool = async (userId, schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT DISTINCT ON (role_code)
            role_id, role_code, role_name, is_system, department_id, department_name,
            principal_verified, assignment_id
     FROM (
       SELECT sr.id AS role_id, sr.code AS role_code, COALESCE(sr.name, usr.role) AS role_name,
              COALESCE(sr.is_system, TRUE) AS is_system,
              sr.department_id, sd.name AS department_name,
              TRUE AS principal_verified, NULL::bigint AS assignment_id, 1 AS prio
       FROM user_school_roles usr
       LEFT JOIN school_roles sr ON sr.school_id = usr.school_id AND sr.code = usr.role
       LEFT JOIN school_departments sd ON sd.id = sr.department_id
       WHERE usr.user_id = $1 AND usr.school_id = $2 AND usr.is_active = TRUE
       UNION ALL
       SELECT sr.id AS role_id, sr.code AS role_code, sr.name AS role_name,
              sr.is_system,
              COALESCE(usra.department_id, sr.department_id) AS department_id,
              sd.name AS department_name,
              usra.principal_verified, usra.id AS assignment_id, 2 AS prio
       FROM user_school_role_assignments usra
       JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
       LEFT JOIN school_departments sd ON sd.id = COALESCE(usra.department_id, sr.department_id)
       WHERE usra.user_id = $1 AND usra.school_id = $2 AND usra.is_active = TRUE
     ) r
     ORDER BY role_code, prio ASC`,
    [userId, schoolId]
  );
  return rows;
};

const hasActivePrincipal = async (schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT 1 FROM (
       SELECT 1 FROM user_school_roles WHERE school_id = $1 AND role = 'principal' AND is_active = TRUE
       UNION ALL
       SELECT 1 FROM user_school_role_assignments usra
       JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
       WHERE usra.school_id = $1 AND sr.code = 'principal' AND usra.is_active = TRUE AND sr.is_active = TRUE
     ) p LIMIT 1`,
    [schoolId]
  );
  return Boolean(rows[0]);
};

// List Staff & ERP Accounts in current school
router.get(
  '/',
  requireAnyPermission(
    'rbac.roles.manage',
    'settings.manage',
    'settings.view',
    'security.login_history.view',
    'people.view',
    'people.manage'
  ),
  async (req, res) => {
    await ensureSchoolRbacSeeded(req.schoolId);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const params = [req.schoolId];
    const filters = [];

    if (search) {
      params.push(`%${search}%`);
      filters.push(
        `(u.name ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length} OR COALESCE(u.phone, '') ILIKE $${params.length} OR COALESCE(u.employee_code, sf.employee_code, t.employee_code, '') ILIKE $${params.length})`
      );
    }
    if (['invited', 'active', 'suspended'].includes(statusFilter)) {
      params.push(statusFilter);
      filters.push(`u.account_status = $${params.length}`);
    }

    const extraWhere = filters.length > 0 ? `AND ${filters.join(' AND ')}` : '';

    const { rows } = await pool.query(
      `SELECT DISTINCT ON (u.id)
              u.id, u.name, u.email, u.phone,
              COALESCE(u.employee_code, sf.employee_code, t.employee_code) AS employee_id,
              u.account_status, u.onboarding_status, u.is_active,
              u.last_login_at, u.last_login_ip, u.created_at,
              (
                SELECT COUNT(*)::int FROM refresh_tokens rt
                WHERE rt.user_id = u.id AND rt.revoked_at IS NULL AND rt.expires_at > NOW()
              ) AS active_sessions_count
       FROM users u
       LEFT JOIN staff sf ON sf.user_id = u.id AND sf.school_id = $1
       LEFT JOIN teachers t ON t.user_id = u.id AND t.school_id = $1
       WHERE (
         u.primary_school_id = $1
         OR EXISTS (
           SELECT 1 FROM user_school_roles usr
           WHERE usr.user_id = u.id AND usr.school_id = $1
             AND usr.role NOT IN ('student', 'parent')
         )
         OR EXISTS (
           SELECT 1 FROM user_school_role_assignments usra
           WHERE usra.user_id = u.id AND usra.school_id = $1
         )
         OR sf.id IS NOT NULL
         OR t.id IS NOT NULL
       )
       ${extraWhere}
       ORDER BY u.id DESC
       LIMIT 200`,
      params
    );

    const enriched = await Promise.all(
      rows.map(async (u) => {
        const roles = await fetchUserRolesAndDeptsInSchool(u.id, req.schoolId);
        return {
          ...u,
          roles,
          departments: [...new Set(roles.map((r) => r.department_name).filter(Boolean))],
        };
      })
    );

    res.json({ success: true, data: enriched });
  }
);

// Create Staff Account (invited status, NO password field)
router.post(
  '/',
  requireFeature('custom_roles'),
  requireAnyPermission('rbac.roles.manage', 'settings.manage', 'people.manage'),
  async (req, res) => {
    const parsed = createStaffAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'Invalid staff account payload', parsed.error.flatten());
    }

    const { fullName, email, mobile, employeeId, departmentId, roleIds } = parsed.data;
    const normalizedEmail = normalizeEmail(email);
    const normalizedPhone = normalizePhone(mobile);
    await ensureSchoolRbacSeeded(req.schoolId);

    const { rows: matchedRoles } = await pool.query(
      `SELECT id, code, name, department_id
       FROM school_roles
       WHERE school_id = $1 AND id = ANY($2::int[]) AND is_active = TRUE`,
      [req.schoolId, roleIds]
    );
    if (matchedRoles.length !== roleIds.length) {
      throw new ApiError(400, 'One or more selected roles were not found or inactive in this school');
    }

    if (departmentId) {
      const deptRes = await pool.query(
        `SELECT id FROM school_departments WHERE id = $1 AND school_id = $2 AND is_active = TRUE LIMIT 1`,
        [departmentId, req.schoolId]
      );
      if (!deptRes.rows[0]) {
        throw new ApiError(404, 'Department not found in this school');
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const dupUser = await client.query(
        `SELECT id, email, phone FROM users WHERE LOWER(email) = $1 OR phone = $2 LIMIT 1`,
        [normalizedEmail, normalizedPhone]
      );
      if (dupUser.rows[0]) {
        throw new ApiError(409, 'A user with this email or mobile number already exists');
      }

      const dupEmpCode = await client.query(
        `SELECT 1 FROM staff WHERE school_id = $1 AND employee_code = $2
         UNION ALL
         SELECT 1 FROM teachers WHERE school_id = $1 AND employee_code = $2
         LIMIT 1`,
        [req.schoolId, employeeId]
      );
      if (dupEmpCode.rows[0]) {
        throw new ApiError(409, `Employee ID "${employeeId}" already exists in this school`);
      }

      const { rows: userRows } = await client.query(
        `INSERT INTO users (
           name, email, phone, password_hash, is_active, account_status, onboarding_status,
           primary_school_id, employee_code
         )
         VALUES ($1, $2, $3, NULL, TRUE, 'invited', 'invited', $4, $5)
         RETURNING id, name, email, phone, account_status, onboarding_status, employee_code, created_at`,
        [fullName, normalizedEmail, normalizedPhone, req.schoolId, employeeId]
      );
      const user = userRows[0];

      const hasOnlyTeacherRole =
        matchedRoles.length === 1 && matchedRoles[0].code === 'teacher';
      if (hasOnlyTeacherRole) {
        await client.query(
          `INSERT INTO teachers (school_id, user_id, employee_code, status)
           VALUES ($1, $2, $3, 'active')`,
          [req.schoolId, user.id, employeeId]
        );
      } else {
        const staffType = matchedRoles.some((r) => r.code === 'guard')
          ? 'guard'
          : matchedRoles.some((r) => r.code === 'driver')
            ? 'driver'
            : matchedRoles.some((r) => r.code === 'clerk')
              ? 'clerk'
              : 'other';
        await client.query(
          `INSERT INTO staff (school_id, user_id, full_name, staff_type, employee_code, phone, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'active')`,
          [req.schoolId, user.id, fullName, staffType, employeeId, normalizedPhone]
        );
      }

      const principalExists = await hasActivePrincipal(req.schoolId, client);
      const actorIsPrincipal = Boolean(
        req.schoolRoles?.includes('principal') || req.schoolPermissions?.['rbac.verify_admin']
      );

      for (const role of matchedRoles) {
        const principalVerified =
          role.code === 'admin' && principalExists && !actorIsPrincipal ? false : true;

        await client.query(
          `INSERT INTO user_school_role_assignments (
             school_id, user_id, role_id, department_id, is_active,
             principal_verified, verified_by, verified_at, assigned_by
           )
           VALUES ($1, $2, $3, $4, TRUE, $5, $6, CASE WHEN $5 THEN NOW() ELSE NULL END, $7)
           ON CONFLICT (school_id, user_id, role_id) DO NOTHING`,
          [
            req.schoolId,
            user.id,
            role.id,
            departmentId || role.department_id || null,
            principalVerified,
            principalVerified ? req.user.id : null,
            req.user.id,
          ]
        );

        if (
          ['admin', 'principal', 'clerk', 'accountant', 'librarian', 'teacher', 'guard', 'driver'].includes(
            role.code
          ) &&
          principalVerified
        ) {
          await client.query(
            `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
             VALUES ($1, $2, $3, TRUE)
             ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
            [user.id, req.schoolId, role.code]
          );
        }
      }

      await writeAdminAudit(
        {
          req,
          entityType: 'staff_account',
          entityId: user.id,
          action: 'staff_account.created',
          severity: 'info',
          summary: `Invited staff account for ${fullName} (${employeeId})`,
          metadata: {
            employeeId,
            roleCodes: matchedRoles.map((r) => r.code),
            departmentId: departmentId || null,
          },
        },
        client
      );

      await client.query('COMMIT');
      res.status(201).json({
        success: true,
        message: 'Staff account created in invited status (password setup via Phase 3 invite link).',
        data: { ...user, roles: matchedRoles },
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// School-wide security login history (append-only read)
router.get(
  '/security/login-history',
  requireAnyPermission('security.login_history.view', 'settings.manage'),
  async (req, res) => {
    const { rows } = await pool.query(
      `SELECT lh.*, u.name AS user_name, u.email AS user_email
       FROM login_history lh
       LEFT JOIN users u ON u.id = lh.user_id
       WHERE lh.school_id = $1
       ORDER BY lh.created_at DESC
       LIMIT 200`,
      [req.schoolId]
    );
    res.json({ success: true, data: rows });
  }
);

// Detail profile + roles + effective permissions
router.get(
  '/:userId',
  requireAnyPermission(
    'rbac.roles.manage',
    'settings.manage',
    'settings.view',
    'security.login_history.view',
    'people.view'
  ),
  async (req, res) => {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new ApiError(400, 'Valid userId is required');
    }

    const profile = await assertUserMemberOfSchool(userId, req.schoolId);
    const roles = await fetchUserRolesAndDeptsInSchool(userId, req.schoolId);
    const roleCodes = roles.filter((r) => r.principal_verified || r.role_code !== 'admin').map((r) => r.role_code);
    const rbacCtx = await resolveUserRbacContext({
      schoolId: req.schoolId,
      userId,
      roles: roleCodes,
    });

    res.json({
      success: true,
      data: {
        profile,
        roles,
        effectivePermissions: rbacCtx.permissions,
        permissionScopes: rbacCtx.scopes,
        departmentIds: rbacCtx.departmentIds,
      },
    });
  }
);

// Active sessions & devices
router.get(
  '/:userId/sessions',
  requireAnyPermission('security.sessions.manage', 'security.login_history.view', 'settings.manage', 'rbac.roles.manage'),
  async (req, res) => {
    const userId = Number(req.params.userId);
    await assertUserMemberOfSchool(userId, req.schoolId);

    const { rows } = await pool.query(
      `SELECT id, session_id, ip_address, approx_location, browser, os, device_type, user_agent,
              created_at, last_seen_at, expires_at, revoked_at,
              (revoked_at IS NULL AND expires_at > NOW()) AS is_active
       FROM refresh_tokens
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId]
    );
    res.json({ success: true, data: rows });
  }
);

// Append-only login history for a user
router.get(
  '/:userId/login-history',
  requireAnyPermission('security.login_history.view', 'security.sessions.manage', 'settings.manage', 'rbac.roles.manage'),
  async (req, res) => {
    const userId = Number(req.params.userId);
    await assertUserMemberOfSchool(userId, req.schoolId);

    const { rows } = await pool.query(
      `SELECT id, school_id, user_id, identifier_attempted, status, failure_reason,
              ip_address, approx_location, browser, os, device_type, session_id, client_type, created_at
       FROM login_history
       WHERE user_id = $1 AND (school_id = $2 OR school_id IS NULL)
       ORDER BY created_at DESC
       LIMIT 100`,
      [userId, req.schoolId]
    );
    res.json({ success: true, data: rows });
  }
);

// Audit activity trail performed by this user within this school
router.get(
  '/:userId/activity',
  requireAnyPermission('settings.view', 'settings.manage', 'rbac.roles.manage', 'security.login_history.view'),
  async (req, res) => {
    const userId = Number(req.params.userId);
    await assertUserMemberOfSchool(userId, req.schoolId);

    const { rows } = await pool.query(
      `SELECT id, entity_type, entity_id, action, severity, summary, metadata, ip_address, created_at
       FROM audit_logs
       WHERE school_id = $1 AND actor_user_id = $2
       ORDER BY created_at DESC
       LIMIT 100`,
      [req.schoolId, userId]
    );
    res.json({ success: true, data: rows });
  }
);

// Suspend user account & terminate active sessions
router.post(
  '/:userId/suspend',
  requireAnyPermission('security.sessions.manage', 'settings.manage', 'rbac.roles.manage'),
  async (req, res) => {
    const userId = Number(req.params.userId);
    if (userId === Number(req.user.id)) {
      throw new ApiError(400, 'You cannot suspend your own account');
    }
    const { reason } = suspendSchema.parse(req.body || {});
    const target = await assertUserMemberOfSchool(userId, req.schoolId);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE users
         SET account_status = 'suspended',
             is_active = FALSE,
             suspended_at = NOW(),
             suspended_by = $2,
             suspended_reason = $3,
             force_logout_after = NOW()
         WHERE id = $1`,
        [userId, req.user.id, reason || 'Suspended by school administrator']
      );
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId]
      );
      await writeAdminAudit(
        {
          req,
          entityType: 'staff_account',
          entityId: userId,
          action: 'staff_account.suspended',
          severity: 'critical',
          summary: `Suspended account ${target.name} (${reason || 'no reason specified'})`,
          metadata: { reason: reason || null },
        },
        client
      );
      await client.query('COMMIT');
      res.json({ success: true, message: 'Account suspended and active sessions terminated.' });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Reactivate suspended account
router.post(
  '/:userId/reactivate',
  requireAnyPermission('security.sessions.manage', 'settings.manage', 'rbac.roles.manage'),
  async (req, res) => {
    const userId = Number(req.params.userId);
    const target = await assertUserMemberOfSchool(userId, req.schoolId);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE users
         SET account_status = CASE WHEN password_hash IS NULL THEN 'invited' ELSE 'active' END,
             is_active = TRUE,
             suspended_at = NULL,
             suspended_by = NULL,
             suspended_reason = NULL
         WHERE id = $1`,
        [userId]
      );
      await writeAdminAudit(
        {
          req,
          entityType: 'staff_account',
          entityId: userId,
          action: 'staff_account.reactivated',
          severity: 'warning',
          summary: `Reactivated account ${target.name}`,
        },
        client
      );
      await client.query('COMMIT');
      res.json({ success: true, message: 'Account reactivated.' });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Force logout all sessions for user
router.post(
  '/:userId/force-logout',
  requireAnyPermission('security.sessions.manage', 'settings.manage'),
  async (req, res) => {
    const userId = Number(req.params.userId);
    const target = await assertUserMemberOfSchool(userId, req.schoolId);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE users SET force_logout_after = NOW() WHERE id = $1`,
        [userId]
      );
      const revRes = await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId]
      );
      await writeAdminAudit(
        {
          req,
          entityType: 'staff_account',
          entityId: userId,
          action: 'staff_account.force_logout',
          severity: 'warning',
          summary: `Forced logout of all sessions for ${target.name}`,
          metadata: { revokedSessionsCount: revRes.rowCount || 0 },
        },
        client
      );
      await client.query('COMMIT');
      res.json({
        success: true,
        message: 'All active sessions invalidated.',
        data: { revokedCount: revRes.rowCount || 0 },
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Revoke a single device/session
router.post(
  '/:userId/sessions/:sessionId/revoke',
  requireAnyPermission('security.sessions.manage', 'settings.manage'),
  async (req, res) => {
    const userId = Number(req.params.userId);
    const sessionId = String(req.params.sessionId || '').trim();
    if (!z.string().uuid().safeParse(sessionId).success) {
      throw new ApiError(400, 'Valid UUID sessionId is required');
    }

    const target = await assertUserMemberOfSchool(userId, req.schoolId);
    const { rowCount } = await pool.query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW()
       WHERE user_id = $1 AND session_id = $2::uuid AND revoked_at IS NULL`,
      [userId, sessionId]
    );
    if (!rowCount) {
      throw new ApiError(404, 'Active session not found');
    }

    await writeAdminAudit({
      req,
      entityType: 'user_session',
      entityId: userId,
      action: 'staff_account.session_revoked',
      severity: 'warning',
      summary: `Revoked session ${sessionId} for ${target.name}`,
      metadata: { sessionId },
    });

    res.json({ success: true, message: 'Session revoked.' });
  }
);

// Resend invite (marks invited & logs audit event; full OTP+link email delivery in Phase 3)
router.post(
  '/:userId/resend-invite',
  requireAnyPermission('rbac.roles.manage', 'settings.manage', 'people.manage'),
  async (req, res) => {
    const userId = Number(req.params.userId);
    const target = await assertUserMemberOfSchool(userId, req.schoolId);
    if (target.account_status === 'suspended') {
      throw new ApiError(400, 'Reactivate this suspended account before resending an invite');
    }

    await pool.query(
      `UPDATE users SET onboarding_status = 'invited', account_status = 'invited' WHERE id = $1`,
      [userId]
    );

    await writeAdminAudit({
      req,
      entityType: 'staff_account',
      entityId: userId,
      action: 'staff_account.invite_resent',
      severity: 'info',
      summary: `Re-queued onboarding invite for ${target.name} (${target.email || target.phone})`,
      metadata: { email: target.email || null, phone: target.phone || null },
    });

    res.json({
      success: true,
      message: 'Invite status refreshed (email/SMS setup link delivery activates in Phase 3).',
    });
  }
);

export default router;
