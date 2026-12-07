import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  ALL_GRANULAR_PERMISSION_KEYS,
  GRANULAR_PERMISSION_CATALOG,
  PERMISSION_SCOPES,
  ROLE_CREATION_TEMPLATES,
  ensureSchoolRbacSeeded,
  requireAnyPermission,
  requirePermission,
  resolveUserRbacContext,
} from '../../middlewares/rbac.middleware.js';
import { assertSchoolSeatLimitTx, requireFeature } from '../../middlewares/license.middleware.js';
import { writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });

const slugifyRoleCode = (raw) =>
  String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);

const VALID_PERMISSION_SET = new Set(ALL_GRANULAR_PERMISSION_KEYS);

const departmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(400).optional().nullable(),
});

const departmentPatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(400).optional().nullable(),
  isActive: z.boolean().optional(),
});

const rolePermissionEntrySchema = z.object({
  permissionKey: z.string().trim().min(2).max(100),
  scope: z.enum(['own', 'assigned_class', 'department', 'school']).default('school'),
  isAllowed: z.boolean().default(true),
});

const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
  baseRole: z.string().trim().min(2).max(60).optional().nullable(),
  permissions: z.array(rolePermissionEntrySchema).default([]),
});

const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
  isActive: z.boolean().optional(),
  permissions: z.array(rolePermissionEntrySchema).optional(),
});

const duplicateRoleSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  code: z.string().trim().min(2).max(60).optional(),
});

const assignmentCreateSchema = z.object({
  userId: z.coerce.number().int().positive(),
  roleId: z.coerce.number().int().positive(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
});

const hasActivePrincipalInSchool = async (schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT 1 FROM (
       SELECT 1 FROM user_school_roles
       WHERE school_id = $1 AND role = 'principal' AND is_active = TRUE
       UNION ALL
       SELECT 1 FROM user_school_role_assignments usra
       JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
       WHERE usra.school_id = $1 AND sr.code = 'principal' AND usra.is_active = TRUE AND sr.is_active = TRUE
     ) p LIMIT 1`,
    [schoolId]
  );
  return Boolean(rows[0]);
};

const assertTargetUserInSchool = async (userId, schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.email, u.phone, u.is_active
     FROM users u
     WHERE u.id = $1
       AND (
         EXISTS (SELECT 1 FROM user_school_roles usr WHERE usr.user_id = u.id AND usr.school_id = $2)
         OR EXISTS (SELECT 1 FROM teachers t WHERE t.user_id = u.id AND t.school_id = $2)
         OR EXISTS (SELECT 1 FROM staff sf WHERE sf.user_id = u.id AND sf.school_id = $2)
         OR EXISTS (SELECT 1 FROM user_school_role_assignments usra WHERE usra.user_id = u.id AND usra.school_id = $2)
       )
     LIMIT 1`,
    [userId, schoolId]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'User not found in this school');
  }
  return rows[0];
};

const validatePermissionEntries = (entries = []) => {
  const seen = new Set();
  const normalized = [];
  for (const item of entries) {
    if (!VALID_PERMISSION_SET.has(item.permissionKey)) {
      throw new ApiError(400, `Unknown permission key: ${item.permissionKey}`);
    }
    if (!PERMISSION_SCOPES.includes(item.scope)) {
      throw new ApiError(400, `Invalid permission scope: ${item.scope}`);
    }
    if (seen.has(item.permissionKey)) continue;
    seen.add(item.permissionKey);
    normalized.push({
      permissionKey: item.permissionKey,
      scope: item.scope,
      isAllowed: item.isAllowed !== false,
    });
  }
  return normalized;
};

const syncRolePermissionsTx = async ({ roleId, schoolId, entries }, client) => {
  await client.query(
    `DELETE FROM school_role_granular_permissions WHERE role_id = $1 AND school_id = $2`,
    [roleId, schoolId]
  );
  for (const entry of entries) {
    await client.query(
      `INSERT INTO school_role_granular_permissions (school_id, role_id, permission_key, scope, is_allowed, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [schoolId, roleId, entry.permissionKey, entry.scope, entry.isAllowed]
    );
  }
};

// Catalog & plan status
router.get(
  '/catalog',
  requireAnyPermission('rbac.roles.manage', 'settings.manage', 'settings.view', 'people.view'),
  async (req, res) => {
    await ensureSchoolRbacSeeded(req.schoolId);
    const { rows: departments } = await pool.query(
      `SELECT id, code, name, description, is_system, is_active
       FROM school_departments
       WHERE school_id = $1
       ORDER BY is_system DESC, name ASC`,
      [req.schoolId]
    );

    const enabledFeatures = req.schoolLicense?.features || {};
    const filteredCatalog = GRANULAR_PERMISSION_CATALOG.filter(
      (entry) => !entry.module || Boolean(enabledFeatures[entry.module])
    );

    res.json({
      success: true,
      data: {
        customRolesEnabled: Boolean(enabledFeatures.custom_roles),
        departmentsEnabled: Boolean(enabledFeatures.departments),
        scopes: PERMISSION_SCOPES,
        templates: ROLE_CREATION_TEMPLATES,
        departments,
        catalog: filteredCatalog,
      },
    });
  }
);

// Departments CRUD
router.get(
  '/departments',
  requireAnyPermission('rbac.roles.manage', 'settings.manage', 'settings.view', 'people.view'),
  async (req, res) => {
    await ensureSchoolRbacSeeded(req.schoolId);
    const { rows } = await pool.query(
      `SELECT id, code, name, description, is_system, is_active, created_at
       FROM school_departments
       WHERE school_id = $1
       ORDER BY is_system DESC, name ASC`,
      [req.schoolId]
    );
    res.json({ success: true, data: rows });
  }
);

router.post(
  '/departments',
  requireFeature('custom_roles'),
  requireAnyPermission('rbac.roles.manage', 'settings.manage'),
  async (req, res) => {
    const parsed = departmentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'Invalid department data', parsed.error.flatten());
    }
    const code = slugifyRoleCode(parsed.data.code || parsed.data.name);
    if (!code) {
      throw new ApiError(400, 'Department code cannot be empty');
    }

    const dup = await pool.query(
      `SELECT id FROM school_departments WHERE school_id = $1 AND code = $2 LIMIT 1`,
      [req.schoolId, code]
    );
    if (dup.rows[0]) {
      throw new ApiError(409, `Department with code "${code}" already exists`);
    }

    const { rows } = await pool.query(
      `INSERT INTO school_departments (school_id, code, name, description, is_system)
       VALUES ($1, $2, $3, $4, FALSE)
       RETURNING *`,
      [req.schoolId, code, parsed.data.name, parsed.data.description || null]
    );
    await writeAdminAudit({
      req,
      entityType: 'school_department',
      entityId: rows[0].id,
      action: 'rbac.department.created',
      metadata: { code, name: parsed.data.name },
    });
    res.status(201).json({ success: true, data: rows[0] });
  }
);

router.patch(
  '/departments/:departmentId',
  requireFeature('custom_roles'),
  requireAnyPermission('rbac.roles.manage', 'settings.manage'),
  async (req, res) => {
    const departmentId = Number(req.params.departmentId);
    if (!Number.isInteger(departmentId) || departmentId <= 0) {
      throw new ApiError(400, 'Valid departmentId is required');
    }
    const parsed = departmentPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'Invalid department update data', parsed.error.flatten());
    }

    const existing = await pool.query(
      `SELECT * FROM school_departments WHERE id = $1 AND school_id = $2 LIMIT 1`,
      [departmentId, req.schoolId]
    );
    if (!existing.rows[0]) {
      throw new ApiError(404, 'Department not found in this school');
    }

    const { rows } = await pool.query(
      `UPDATE school_departments
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           is_active = COALESCE($3, is_active),
           updated_at = NOW()
       WHERE id = $4 AND school_id = $5
       RETURNING *`,
      [
        parsed.data.name ?? null,
        parsed.data.description !== undefined ? parsed.data.description : null,
        parsed.data.isActive ?? null,
        departmentId,
        req.schoolId,
      ]
    );
    await writeAdminAudit({
      req,
      entityType: 'school_department',
      entityId: departmentId,
      action: 'rbac.department.updated',
      metadata: parsed.data,
    });
    res.json({ success: true, data: rows[0] });
  }
);

// List roles with permissions & assigned user counts
router.get(
  '/roles',
  requireAnyPermission('rbac.roles.manage', 'settings.manage', 'settings.view', 'people.view'),
  async (req, res) => {
    await ensureSchoolRbacSeeded(req.schoolId);
    const { rows: roleRows } = await pool.query(
      `SELECT sr.*, sd.name AS department_name, sd.code AS department_code,
              (
                SELECT COUNT(DISTINCT u_id)::int FROM (
                  SELECT usra.user_id AS u_id
                  FROM user_school_role_assignments usra
                  WHERE usra.school_id = sr.school_id AND usra.role_id = sr.id AND usra.is_active = TRUE
                  UNION
                  SELECT usr.user_id AS u_id
                  FROM user_school_roles usr
                  WHERE usr.school_id = sr.school_id AND usr.role = sr.code AND usr.is_active = TRUE
                ) assigned
              ) AS assigned_user_count
       FROM school_roles sr
       LEFT JOIN school_departments sd ON sd.id = sr.department_id
       WHERE sr.school_id = $1
       ORDER BY sr.is_system DESC, sr.name ASC`,
      [req.schoolId]
    );

    const { rows: permRows } = await pool.query(
      `SELECT role_id, permission_key, scope, is_allowed
       FROM school_role_granular_permissions
       WHERE school_id = $1`,
      [req.schoolId]
    );

    const permByRoleId = new Map();
    for (const row of permRows) {
      if (!permByRoleId.has(row.role_id)) permByRoleId.set(row.role_id, []);
      permByRoleId.get(row.role_id).push({
        permissionKey: row.permission_key,
        scope: row.scope,
        isAllowed: Boolean(row.is_allowed),
      });
    }

    const enriched = await Promise.all(
      roleRows.map(async (role) => {
        const explicitPermissions = permByRoleId.get(role.id) || [];
        let effectivePermissions = {};
        if (explicitPermissions.length === 0) {
          const ctx = await resolveUserRbacContext({
            schoolId: req.schoolId,
            roles: [role.code],
          });
          effectivePermissions = ctx.permissions;
        }
        return {
          ...role,
          explicitPermissions,
          effectivePermissions,
        };
      })
    );

    res.json({ success: true, data: enriched });
  }
);

// Create custom DB role (plan gated by custom_roles)
router.post(
  '/roles',
  requireFeature('custom_roles'),
  requireAnyPermission('rbac.roles.manage', 'settings.manage'),
  async (req, res) => {
    const parsed = createRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'Invalid role payload', parsed.error.flatten());
    }

    await ensureSchoolRbacSeeded(req.schoolId);
    const code = slugifyRoleCode(parsed.data.code || parsed.data.name);
    if (!code || code === 'admin' || code === 'super_admin') {
      throw new ApiError(400, 'Role code is reserved or invalid');
    }

    if (parsed.data.departmentId) {
      const dept = await pool.query(
        `SELECT id FROM school_departments WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [parsed.data.departmentId, req.schoolId]
      );
      if (!dept.rows[0]) {
        throw new ApiError(404, 'Department not found in this school');
      }
    }

    const permissions = validatePermissionEntries(parsed.data.permissions);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const dup = await client.query(
        `SELECT id FROM school_roles WHERE school_id = $1 AND code = $2 LIMIT 1`,
        [req.schoolId, code]
      );
      if (dup.rows[0]) {
        throw new ApiError(409, `Role code "${code}" already exists in this school`);
      }

      const insertRes = await client.query(
        `INSERT INTO school_roles (
           school_id, department_id, code, name, description, base_role, is_system, is_active, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, FALSE, TRUE, $7)
         RETURNING *`,
        [
          req.schoolId,
          parsed.data.departmentId || null,
          code,
          parsed.data.name,
          parsed.data.description || null,
          parsed.data.baseRole || null,
          req.user.id,
        ]
      );
      const role = insertRes.rows[0];
      await syncRolePermissionsTx({ roleId: role.id, schoolId: req.schoolId, entries: permissions }, client);
      await writeAdminAudit(
        {
          req,
          entityType: 'school_role',
          entityId: role.id,
          action: 'rbac.role.created',
          metadata: { code, name: role.name, permissionCount: permissions.length },
        },
        client
      );
      await client.query('COMMIT');
      res.status(201).json({ success: true, data: { ...role, explicitPermissions: permissions } });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Update role metadata / active flag / granular permissions
router.patch(
  '/roles/:roleId',
  requireFeature('custom_roles'),
  requireAnyPermission('rbac.roles.manage', 'settings.manage'),
  async (req, res) => {
    const roleId = Number(req.params.roleId);
    if (!Number.isInteger(roleId) || roleId <= 0) {
      throw new ApiError(400, 'Valid roleId is required');
    }
    const parsed = updateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'Invalid role update payload', parsed.error.flatten());
    }

    const existingRes = await pool.query(
      `SELECT * FROM school_roles WHERE id = $1 AND school_id = $2 LIMIT 1`,
      [roleId, req.schoolId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new ApiError(404, 'Role not found in this school');
    }
    if (existing.code === 'admin' && parsed.data.isActive === false) {
      throw new ApiError(400, 'School Admin system role cannot be deactivated');
    }
    if (existing.code === 'admin' && parsed.data.permissions) {
      throw new ApiError(400, 'School Admin always holds every module included in your plan');
    }

    if (parsed.data.departmentId) {
      const dept = await pool.query(
        `SELECT id FROM school_departments WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [parsed.data.departmentId, req.schoolId]
      );
      if (!dept.rows[0]) {
        throw new ApiError(404, 'Department not found in this school');
      }
    }

    const normalizedPerms = parsed.data.permissions
      ? validatePermissionEntries(parsed.data.permissions)
      : null;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `UPDATE school_roles
         SET name = COALESCE($1, name),
             description = COALESCE($2, description),
             department_id = CASE WHEN $3::boolean THEN $4 ELSE department_id END,
             is_active = COALESCE($5, is_active),
             updated_at = NOW()
         WHERE id = $6 AND school_id = $7
         RETURNING *`,
        [
          parsed.data.name ?? null,
          parsed.data.description !== undefined ? parsed.data.description : null,
          parsed.data.departmentId !== undefined,
          parsed.data.departmentId || null,
          parsed.data.isActive ?? null,
          roleId,
          req.schoolId,
        ]
      );

      if (normalizedPerms) {
        await syncRolePermissionsTx(
          { roleId, schoolId: req.schoolId, entries: normalizedPerms },
          client
        );
      }

      await writeAdminAudit(
        {
          req,
          entityType: 'school_role',
          entityId: roleId,
          action: 'rbac.role.updated',
          metadata: {
            code: existing.code,
            isActive: parsed.data.isActive,
            permissionCount: normalizedPerms ? normalizedPerms.length : undefined,
          },
        },
        client
      );
      await client.query('COMMIT');
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Duplicate an existing role + its permissions
router.post(
  '/roles/:roleId/duplicate',
  requireFeature('custom_roles'),
  requireAnyPermission('rbac.roles.manage', 'settings.manage'),
  async (req, res) => {
    const roleId = Number(req.params.roleId);
    if (!Number.isInteger(roleId) || roleId <= 0) {
      throw new ApiError(400, 'Valid roleId is required');
    }
    const parsed = duplicateRoleSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new ApiError(400, 'Invalid duplicate role request', parsed.error.flatten());
    }

    const srcRes = await pool.query(
      `SELECT * FROM school_roles WHERE id = $1 AND school_id = $2 LIMIT 1`,
      [roleId, req.schoolId]
    );
    const src = srcRes.rows[0];
    if (!src) {
      throw new ApiError(404, 'Source role not found in this school');
    }

    const newName = parsed.data.name || `${src.name} (Copy)`;
    let newCode = slugifyRoleCode(parsed.data.code || `${src.code}_copy_${Date.now().toString().slice(-4)}`);
    if (!newCode || newCode === 'admin') newCode = `${src.code}_copy`;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const dup = await client.query(
        `SELECT id FROM school_roles WHERE school_id = $1 AND code = $2 LIMIT 1`,
        [req.schoolId, newCode]
      );
      if (dup.rows[0]) {
        throw new ApiError(409, `Role code "${newCode}" already exists`);
      }

      const { rows } = await client.query(
        `INSERT INTO school_roles (
           school_id, department_id, code, name, description, base_role, is_system, is_active, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, FALSE, TRUE, $7)
         RETURNING *`,
        [
          req.schoolId,
          src.department_id,
          newCode,
          newName,
          src.description,
          src.base_role || src.code,
          req.user.id,
        ]
      );
      const copy = rows[0];

      await client.query(
        `INSERT INTO school_role_granular_permissions (school_id, role_id, permission_key, scope, is_allowed)
         SELECT school_id, $1, permission_key, scope, is_allowed
         FROM school_role_granular_permissions
         WHERE school_id = $2 AND role_id = $3`,
        [copy.id, req.schoolId, src.id]
      );

      await writeAdminAudit(
        {
          req,
          entityType: 'school_role',
          entityId: copy.id,
          action: 'rbac.role.duplicated',
          metadata: { sourceRoleId: src.id, code: copy.code },
        },
        client
      );
      await client.query('COMMIT');
      res.status(201).json({ success: true, data: copy });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// View users assigned to a specific role
router.get(
  '/roles/:roleId/users',
  requireAnyPermission('rbac.roles.manage', 'settings.manage', 'settings.view', 'people.view'),
  async (req, res) => {
    const roleId = Number(req.params.roleId);
    if (!Number.isInteger(roleId) || roleId <= 0) {
      throw new ApiError(400, 'Valid roleId is required');
    }
    const roleRes = await pool.query(
      `SELECT id, code, name FROM school_roles WHERE id = $1 AND school_id = $2 LIMIT 1`,
      [roleId, req.schoolId]
    );
    const role = roleRes.rows[0];
    if (!role) {
      throw new ApiError(404, 'Role not found in this school');
    }

    const { rows } = await pool.query(
      `SELECT DISTINCT ON (u.id)
              u.id AS user_id, u.name, u.email, u.phone, u.is_active AS user_active,
              COALESCE(usra.principal_verified, TRUE) AS principal_verified,
              usra.id AS assignment_id,
              COALESCE(usra.created_at, usr.created_at) AS assigned_at
       FROM users u
       LEFT JOIN user_school_role_assignments usra
         ON usra.user_id = u.id AND usra.school_id = $1 AND usra.role_id = $2 AND usra.is_active = TRUE
       LEFT JOIN user_school_roles usr
         ON usr.user_id = u.id AND usr.school_id = $1 AND usr.role = $3 AND usr.is_active = TRUE
       WHERE usra.id IS NOT NULL OR usr.id IS NOT NULL
       ORDER BY u.id`,
      [req.schoolId, roleId, role.code]
    );

    res.json({ success: true, data: { role, users: rows } });
  }
);

// School-scoped user directory for assigning roles cleanly
router.get(
  '/users',
  requireAnyPermission('rbac.roles.manage', 'settings.manage', 'people.view', 'people.manage'),
  async (req, res) => {
    const search = String(req.query.search || '').trim();
    const params = [req.schoolId];
    let searchSql = '';
    if (search) {
      params.push(`%${search}%`);
      searchSql = `AND (u.name ILIKE $2 OR COALESCE(u.email, '') ILIKE $2 OR COALESCE(u.phone, '') ILIKE $2)`;
    }

    const { rows } = await pool.query(
      `SELECT DISTINCT u.id, u.name, u.email, u.phone, u.is_active
       FROM users u
       WHERE (
         EXISTS (SELECT 1 FROM user_school_roles usr WHERE usr.user_id = u.id AND usr.school_id = $1)
         OR EXISTS (SELECT 1 FROM teachers t WHERE t.user_id = u.id AND t.school_id = $1)
         OR EXISTS (SELECT 1 FROM staff sf WHERE sf.user_id = u.id AND sf.school_id = $1)
         OR EXISTS (SELECT 1 FROM user_school_role_assignments usra WHERE usra.user_id = u.id AND usra.school_id = $1)
       )
       ${searchSql}
       ORDER BY u.name ASC
       LIMIT 100`,
      params
    );
    res.json({ success: true, data: rows });
  }
);

// List all multi-role assignments in this school
router.get(
  '/assignments',
  requireAnyPermission('rbac.roles.manage', 'rbac.verify_admin', 'settings.manage', 'settings.view'),
  async (req, res) => {
    await ensureSchoolRbacSeeded(req.schoolId);
    const { rows } = await pool.query(
      `SELECT usra.id, usra.user_id, u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
              usra.role_id, sr.code AS role_code, sr.name AS role_name, sr.is_system,
              COALESCE(usra.department_id, sr.department_id) AS department_id,
              sd.name AS department_name,
              usra.is_active, usra.principal_verified, usra.verified_by, usra.verified_at, usra.created_at
       FROM user_school_role_assignments usra
       JOIN users u ON u.id = usra.user_id
       JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
       LEFT JOIN school_departments sd ON sd.id = COALESCE(usra.department_id, sr.department_id)
       WHERE usra.school_id = $1 AND usra.is_active = TRUE
       ORDER BY usra.principal_verified ASC, usra.created_at DESC`,
      [req.schoolId]
    );
    res.json({ success: true, data: rows });
  }
);

// Assign a user to a role (supports multiple active roles per user)
router.post(
  '/assignments',
  requireAnyPermission('rbac.roles.manage', 'settings.manage', 'people.manage'),
  async (req, res) => {
    const parsed = assignmentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'Invalid role assignment payload', parsed.error.flatten());
    }
    const { userId, roleId, departmentId } = parsed.data;
    await ensureSchoolRbacSeeded(req.schoolId);

    await assertTargetUserInSchool(userId, req.schoolId);

    const roleRes = await pool.query(
      `SELECT * FROM school_roles WHERE id = $1 AND school_id = $2 AND is_active = TRUE LIMIT 1`,
      [roleId, req.schoolId]
    );
    const role = roleRes.rows[0];
    if (!role) {
      throw new ApiError(404, 'Role not found or inactive in this school');
    }

    if (
      role.code !== 'admin' &&
      !['teacher', 'student', 'parent', 'guard', 'driver'].includes(role.code) &&
      !req.schoolLicense?.features?.custom_roles
    ) {
      throw new ApiError(
        403,
        'Department and custom staff roles require a Growth or Enterprise plan'
      );
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const principalExists = await hasActivePrincipalInSchool(req.schoolId, client);
      const actorIsPrincipal = Boolean(
        req.schoolRoles?.includes('principal') || req.schoolPermissions?.['rbac.verify_admin']
      );

      let principalVerified = true;
      if (role.code === 'admin' && principalExists && !actorIsPrincipal) {
        principalVerified = false;
      }

      if (role.code === 'admin' && principalVerified) {
        await assertSchoolSeatLimitTx(client, {
          schoolId: req.schoolId,
          seatType: 'admin',
          targetUserId: userId,
        });
      }

      const upsertRes = await client.query(
        `INSERT INTO user_school_role_assignments (
           school_id, user_id, role_id, department_id, is_active,
           principal_verified, verified_by, verified_at, assigned_by
         )
         VALUES ($1, $2, $3, $4, TRUE, $5, $6, CASE WHEN $5 THEN NOW() ELSE NULL END, $7)
         ON CONFLICT (school_id, user_id, role_id)
         DO UPDATE SET
           department_id = COALESCE(EXCLUDED.department_id, user_school_role_assignments.department_id),
           is_active = TRUE,
           principal_verified = EXCLUDED.principal_verified,
           verified_by = EXCLUDED.verified_by,
           verified_at = EXCLUDED.verified_at,
           assigned_by = EXCLUDED.assigned_by
         RETURNING *`,
        [
          req.schoolId,
          userId,
          roleId,
          departmentId || role.department_id || null,
          principalVerified,
          principalVerified ? req.user.id : null,
          req.user.id,
        ]
      );

      if (
        ['admin', 'principal', 'clerk', 'accountant', 'librarian', 'teacher', 'guard', 'driver', 'student', 'parent'].includes(
          role.code
        ) &&
        principalVerified
      ) {
        await client.query(
          `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
           VALUES ($1, $2, $3, TRUE)
           ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
          [userId, req.schoolId, role.code]
        );
      }

      await writeAdminAudit(
        {
          req,
          entityType: 'user_school_role_assignment',
          entityId: upsertRes.rows[0].id,
          action: 'rbac.assignment.created',
          metadata: {
            userId,
            roleId,
            roleCode: role.code,
            principalVerified,
          },
        },
        client
      );
      await client.query('COMMIT');
      res.status(201).json({
        success: true,
        message: principalVerified
          ? 'Role assigned successfully'
          : 'School Admin role assigned and awaiting Principal verification',
        data: {
          ...upsertRes.rows[0],
          role_code: role.code,
          role_name: role.name,
          pendingPrincipalVerification: !principalVerified,
        },
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Revoke a role assignment
router.delete(
  '/assignments/:assignmentId',
  requireAnyPermission('rbac.roles.manage', 'settings.manage'),
  async (req, res) => {
    const assignmentId = Number(req.params.assignmentId);
    if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
      throw new ApiError(400, 'Valid assignmentId is required');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existingRes = await client.query(
        `SELECT usra.*, sr.code AS role_code
         FROM user_school_role_assignments usra
         JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
         WHERE usra.id = $1 AND usra.school_id = $2
         LIMIT 1`,
        [assignmentId, req.schoolId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new ApiError(404, 'Role assignment not found in this school');
      }
      if (existing.role_code === 'admin' && Number(existing.user_id) === Number(req.user.id)) {
        throw new ApiError(400, 'You cannot revoke your own School Admin role');
      }

      await client.query(
        `UPDATE user_school_role_assignments SET is_active = FALSE WHERE id = $1 AND school_id = $2`,
        [assignmentId, req.schoolId]
      );
      await client.query(
        `UPDATE user_school_roles SET is_active = FALSE WHERE user_id = $1 AND school_id = $2 AND role = $3`,
        [existing.user_id, req.schoolId, existing.role_code]
      );

      await writeAdminAudit(
        {
          req,
          entityType: 'user_school_role_assignment',
          entityId: assignmentId,
          action: 'rbac.assignment.revoked',
          metadata: { userId: existing.user_id, roleCode: existing.role_code },
        },
        client
      );
      await client.query('COMMIT');
      res.json({ success: true, message: 'Role assignment revoked' });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

// Principal verifies a pending School Admin assignment
router.post(
  '/assignments/:assignmentId/verify-admin',
  requirePermission('rbac.verify_admin'),
  async (req, res) => {
    const assignmentId = Number(req.params.assignmentId);
    if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
      throw new ApiError(400, 'Valid assignmentId is required');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existingRes = await client.query(
        `SELECT usra.*, sr.code AS role_code
         FROM user_school_role_assignments usra
         JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
         WHERE usra.id = $1 AND usra.school_id = $2 AND usra.is_active = TRUE
         LIMIT 1`,
        [assignmentId, req.schoolId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new ApiError(404, 'Role assignment not found in this school');
      }
      if (existing.role_code !== 'admin') {
        throw new ApiError(400, 'Only School Admin role assignments require Principal verification');
      }

      await assertSchoolSeatLimitTx(client, {
        schoolId: req.schoolId,
        seatType: 'admin',
        targetUserId: existing.user_id,
      });

      const { rows } = await client.query(
        `UPDATE user_school_role_assignments
         SET principal_verified = TRUE, verified_by = $1, verified_at = NOW()
         WHERE id = $2 AND school_id = $3
         RETURNING *`,
        [req.user.id, assignmentId, req.schoolId]
      );

      await client.query(
        `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
         VALUES ($1, $2, 'admin', TRUE)
         ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
        [existing.user_id, req.schoolId]
      );

      await writeAdminAudit(
        {
          req,
          entityType: 'user_school_role_assignment',
          entityId: assignmentId,
          action: 'rbac.admin.verified',
          metadata: { verifiedUserId: existing.user_id },
        },
        client
      );
      await client.query('COMMIT');
      res.json({
        success: true,
        message: 'School Admin role verified by Principal',
        data: rows[0],
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
);

export default router;
