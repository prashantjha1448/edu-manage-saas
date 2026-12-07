import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { insertPlatformAuditLogTx } from './platform.onboarding.repository.js';

export const REMINDER_WINDOWS_DAYS = [30, 14, 7, 1];

export const computeDueReminderWindow = (endsAt, now = new Date()) => {
  if (!endsAt) return null;
  const endMs = new Date(endsAt).getTime();
  const nowMs = now.getTime();
  if (!Number.isFinite(endMs) || endMs < nowMs) return null;
  const daysRemaining = Math.ceil((endMs - nowMs) / 86400000);
  if (daysRemaining <= 1) return 1;
  if (daysRemaining <= 7) return 7;
  if (daysRemaining <= 14) return 14;
  if (daysRemaining <= 30) return 30;
  return null;
};

const syncPlanModulesTx = async (client, planId, featuresObj = {}) => {
  if (!featuresObj || typeof featuresObj !== 'object') return;
  for (const [code, enabled] of Object.entries(featuresObj)) {
    const modCheck = await client.query(`SELECT code FROM modules WHERE code = $1 LIMIT 1`, [code]);
    if (!modCheck.rows[0]) continue;
    await client.query(
      `INSERT INTO plan_modules (plan_id, module_code, is_enabled)
       VALUES ($1, $2, $3)
       ON CONFLICT (plan_id, module_code) DO UPDATE SET is_enabled = EXCLUDED.is_enabled`,
      [planId, code, Boolean(enabled)]
    );
  }
};

export const findConfigurablePlans = async () => {
  const { rows } = await pool.query(
    `SELECT p.id, p.code, p.name, p.description, p.price_paise, p.billing_cycle,
            p.default_max_students, p.max_teachers, p.max_admins,
            p.default_max_storage_mb, p.features, p.extra_limits, p.is_active,
            p.created_at, p.updated_at,
            COALESCE(
              (SELECT json_agg(json_build_object('module_code', pm.module_code, 'is_enabled', pm.is_enabled) ORDER BY pm.module_code)
               FROM plan_modules pm
               WHERE pm.plan_id = p.id),
              '[]'::json
            ) AS plan_modules
     FROM plans p
     ORDER BY p.price_paise ASC, p.id ASC`
  );
  return rows;
};

export const createSubscriptionPlanTx = async ({
  code,
  name,
  description = null,
  pricePaise,
  billingCycle = 'annual',
  defaultMaxStudents,
  maxTeachers,
  maxAdmins,
  defaultMaxStorageMb,
  features = {},
  extraLimits = {},
  isActive = true,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO plans (
         code, name, description, price_paise, billing_cycle,
         default_max_students, max_teachers, max_admins, default_max_storage_mb,
         features, extra_limits, is_active
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12)
       RETURNING *`,
      [
        code.toLowerCase(),
        name,
        description,
        pricePaise,
        billingCycle,
        defaultMaxStudents,
        maxTeachers,
        maxAdmins,
        defaultMaxStorageMb,
        JSON.stringify(features || {}),
        JSON.stringify(extraLimits || {}),
        isActive,
      ]
    );
    const plan = rows[0];
    await syncPlanModulesTx(client, plan.id, features);

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      entityType: 'plan',
      entityId: plan.id,
      action: 'platform.plan_created',
      reason: `Created configurable plan ${plan.code}`,
      afterState: plan,
      ipAddress,
    });

    await client.query('COMMIT');
    return plan;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const updateSubscriptionPlanTx = async ({
  planId,
  name,
  description,
  pricePaise,
  billingCycle,
  defaultMaxStudents,
  maxTeachers,
  maxAdmins,
  defaultMaxStorageMb,
  features,
  extraLimits,
  isActive,
  reason,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevRes = await client.query(`SELECT * FROM plans WHERE id = $1 FOR UPDATE`, [planId]);
    const before = prevRes.rows[0];
    if (!before) {
      throw new ApiError(404, 'Subscription plan not found');
    }

    const { rows } = await client.query(
      `UPDATE plans
       SET name = COALESCE($2, name),
           description = CASE WHEN $3 THEN $4 ELSE description END,
           price_paise = COALESCE($5, price_paise),
           billing_cycle = COALESCE($6, billing_cycle),
           default_max_students = COALESCE($7, default_max_students),
           max_teachers = COALESCE($8, max_teachers),
           max_admins = COALESCE($9, max_admins),
           default_max_storage_mb = COALESCE($10, default_max_storage_mb),
           features = COALESCE($11::jsonb, features),
           extra_limits = COALESCE($12::jsonb, extra_limits),
           is_active = COALESCE($13, is_active),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        planId,
        name ?? null,
        description !== undefined,
        description ?? null,
        pricePaise ?? null,
        billingCycle ?? null,
        defaultMaxStudents ?? null,
        maxTeachers ?? null,
        maxAdmins ?? null,
        defaultMaxStorageMb ?? null,
        features !== undefined ? JSON.stringify(features) : null,
        extraLimits !== undefined ? JSON.stringify(extraLimits) : null,
        isActive ?? null,
      ]
    );
    const updated = rows[0];

    if (features !== undefined) {
      await syncPlanModulesTx(client, planId, features);
    }

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      entityType: 'plan',
      entityId: planId,
      action: 'platform.plan_updated',
      reason,
      beforeState: before,
      afterState: updated,
      ipAddress,
    });

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findCentralModuleRegistry = async () => {
  const { rows } = await pool.query(
    `SELECT m.*,
            (SELECT COUNT(*)::int FROM school_module_overrides smo WHERE smo.module_code = m.code AND smo.is_enabled = TRUE) AS override_enabled_count,
            (SELECT COUNT(*)::int FROM school_module_overrides smo WHERE smo.module_code = m.code AND smo.is_enabled = FALSE) AS override_disabled_count
     FROM modules m
     ORDER BY m.category ASC, m.id ASC`
  );
  return rows;
};

export const upsertModuleRegistryEntryTx = async ({
  code,
  name,
  description = null,
  category = 'core',
  availabilityStatus = 'ga',
  releaseAt = null,
  dependsOn = null,
  isActive = true,
  reason = null,
  platformAdminId,
  ipAddress = null,
}) => {
  const normalizedCode = code.trim().toLowerCase();
  if (dependsOn && dependsOn.trim().toLowerCase() === normalizedCode) {
    throw new ApiError(400, 'A module cannot depend on itself');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (dependsOn) {
      const depCheck = await client.query(`SELECT code FROM modules WHERE code = $1 LIMIT 1`, [
        dependsOn.trim().toLowerCase(),
      ]);
      if (!depCheck.rows[0]) {
        throw new ApiError(400, `Dependency module "${dependsOn}" not found in registry`);
      }
    }

    const prevRes = await client.query(`SELECT * FROM modules WHERE code = $1`, [normalizedCode]);
    const before = prevRes.rows[0] || null;

    const { rows } = await client.query(
      `INSERT INTO modules (
         code, name, description, category, availability_status, release_at, depends_on, is_active
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         category = EXCLUDED.category,
         availability_status = EXCLUDED.availability_status,
         release_at = EXCLUDED.release_at,
         depends_on = EXCLUDED.depends_on,
         is_active = EXCLUDED.is_active,
         updated_at = NOW()
       RETURNING *`,
      [
        normalizedCode,
        name,
        description,
        category,
        availabilityStatus,
        releaseAt,
        dependsOn ? dependsOn.trim().toLowerCase() : null,
        isActive,
      ]
    );
    const updated = rows[0];

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      entityType: 'module',
      entityId: updated.id,
      action: before ? 'platform.module_updated' : 'platform.module_created',
      reason: reason || `Updated registry entry ${normalizedCode} (${availabilityStatus})`,
      beforeState: before,
      afterState: updated,
      ipAddress,
    });

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const setSchoolModuleOverrideTx = async ({
  schoolId,
  moduleCode,
  isEnabled,
  reason,
  platformAdminId,
  ipAddress = null,
}) => {
  const code = moduleCode.trim().toLowerCase();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const modRes = await client.query(`SELECT * FROM modules WHERE code = $1 LIMIT 1`, [code]);
    const mod = modRes.rows[0];
    if (!mod) {
      throw new ApiError(404, `Module "${code}" does not exist in central registry`);
    }

    const licRes = await client.query(
      `SELECT sl.*, p.features AS plan_features
       FROM school_licenses sl
       JOIN plans p ON p.id = sl.plan_id
       WHERE sl.school_id = $1
       FOR UPDATE`,
      [schoolId]
    );
    const license = licRes.rows[0];
    if (!license) {
      throw new ApiError(404, 'License not found for this school');
    }

    if (isEnabled && mod.depends_on) {
      const depOverride = await client.query(
        `SELECT is_enabled FROM school_module_overrides WHERE school_id = $1 AND module_code = $2`,
        [schoolId, mod.depends_on]
      );
      const merged = { ...(license.plan_features || {}), ...(license.feature_flags || {}) };
      const depEnabled =
        depOverride.rows[0] !== undefined
          ? Boolean(depOverride.rows[0].is_enabled)
          : Boolean(merged[mod.depends_on]);
      if (!depEnabled) {
        throw new ApiError(
          400,
          `Module "${code}" depends on "${mod.depends_on}". Enable "${mod.depends_on}" first.`
        );
      }
    }

    const prevOverrideRes = await client.query(
      `SELECT is_enabled FROM school_module_overrides WHERE school_id = $1 AND module_code = $2`,
      [schoolId, code]
    );
    const beforeState = {
      moduleCode: code,
      overrideEnabled: prevOverrideRes.rows[0]?.is_enabled ?? null,
      flagEnabled: Boolean(license.feature_flags?.[code]),
    };

    await client.query(
      `INSERT INTO school_module_overrides (school_id, module_code, is_enabled, reason, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (school_id, module_code) DO UPDATE SET
         is_enabled = EXCLUDED.is_enabled,
         reason = EXCLUDED.reason,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [schoolId, code, isEnabled, reason, platformAdminId]
    );

    const nextFlags = { ...(license.feature_flags || {}), [code]: Boolean(isEnabled) };
    const updatedLicRes = await client.query(
      `UPDATE school_licenses
       SET feature_flags = $2::jsonb,
           updated_by = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [license.id, JSON.stringify(nextFlags), platformAdminId]
    );

    const afterState = {
      moduleCode: code,
      overrideEnabled: Boolean(isEnabled),
      flagEnabled: Boolean(isEnabled),
    };

    await client.query(
      `INSERT INTO license_history (
         school_id, license_id, action, reason, previous_plan_id, new_plan_id,
         previous_snapshot, new_snapshot, changed_by
       )
       VALUES ($1, $2, 'modules_updated', $3, $4, $4, $5::jsonb, $6::jsonb, $7)`,
      [
        schoolId,
        license.id,
        reason,
        license.plan_id,
        JSON.stringify(beforeState),
        JSON.stringify(afterState),
        platformAdminId,
      ]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      schoolId,
      entityType: 'school_module_override',
      entityId: license.id,
      action: 'platform.school_module_overridden',
      reason,
      beforeState,
      afterState,
      ipAddress,
    });

    await client.query('COMMIT');
    return updatedLicRes.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const performLicenseLifecycleActionTx = async ({
  schoolId,
  action,
  planCode = null,
  startsAt = null,
  endsAt = null,
  graceEndsAt = undefined,
  extendDays = null,
  status = null,
  maxStudents = null,
  maxTeachers = null,
  maxAdmins = null,
  maxStorageMb = null,
  billingCycle = null,
  customPricePaise = undefined,
  paymentStatus = null,
  reason,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const sch = await client.query(`SELECT id FROM schools WHERE id = $1 FOR UPDATE`, [schoolId]);
    if (!sch.rows[0]) {
      throw new ApiError(404, 'School not found');
    }

    const prevRes = await client.query(
      `SELECT sl.*, p.code AS plan_code, p.name AS plan_name, p.price_paise AS plan_price_paise
       FROM school_licenses sl
       JOIN plans p ON p.id = sl.plan_id
       WHERE sl.school_id = $1
       FOR UPDATE`,
      [schoolId]
    );
    const before = prevRes.rows[0] || null;
    if (!before && action !== 'activated' && action !== 'created') {
      throw new ApiError(404, 'License not found for this school');
    }

    let targetPlan = null;
    if (planCode) {
      const pRes = await client.query(
        `SELECT * FROM plans WHERE LOWER(code) = $1 AND is_active = TRUE LIMIT 1`,
        [planCode.toLowerCase()]
      );
      targetPlan = pRes.rows[0];
      if (!targetPlan) {
        throw new ApiError(400, `Unknown plan code: ${planCode}`);
      }
    }

    let nextPlanId = targetPlan ? targetPlan.id : before?.plan_id;
    let nextStatus = before?.status || 'active';
    const nextStartsAt = startsAt || before?.starts_at || new Date().toISOString();
    let nextEndsAt = endsAt || before?.ends_at;
    let nextGrace =
      graceEndsAt !== undefined ? graceEndsAt : (before?.grace_ends_at ?? null);
    let nextMaxStudents = maxStudents ?? before?.max_students ?? targetPlan?.default_max_students;
    let nextMaxTeachers = maxTeachers ?? before?.max_teachers ?? targetPlan?.max_teachers ?? 50;
    let nextMaxAdmins = maxAdmins ?? before?.max_admins ?? targetPlan?.max_admins ?? 3;
    let nextMaxStorageMb =
      maxStorageMb ?? before?.max_storage_mb ?? targetPlan?.default_max_storage_mb;
    let nextBillingCycle = billingCycle ?? before?.billing_cycle ?? targetPlan?.billing_cycle ?? 'annual';
    let nextPricePaise = targetPlan ? targetPlan.price_paise : (before?.price_paise ?? 0);
    const nextCustomPricePaise =
      customPricePaise !== undefined ? customPricePaise : (before?.custom_price_paise ?? null);
    let nextPaymentStatus = paymentStatus ?? before?.payment_status ?? 'paid';
    let nextFeatureFlags = before?.feature_flags || {};
    let nextSuspendedAt = before?.suspended_at ?? null;

    let historyAction = 'status_changed';

    if (action === 'activated' || action === 'reactivated') {
      nextStatus = 'active';
      nextSuspendedAt = null;
      historyAction = action;
      if (!nextEndsAt) {
        nextEndsAt = new Date(Date.now() + 365 * 86400000).toISOString();
      }
    } else if (action === 'suspended') {
      nextStatus = 'suspended';
      nextSuspendedAt = new Date().toISOString();
      historyAction = 'suspended';
    } else if (action === 'renewed' || action === 'extended') {
      const baseEndMs = Math.max(Date.now(), before?.ends_at ? new Date(before.ends_at).getTime() : Date.now());
      if (!endsAt) {
        const days = Number(extendDays) > 0 ? Number(extendDays) : 365;
        nextEndsAt = new Date(baseEndMs + days * 86400000).toISOString();
      }
      if (graceEndsAt === undefined) {
        nextGrace = new Date(new Date(nextEndsAt).getTime() + 7 * 86400000).toISOString();
      }
      if (action === 'renewed') {
        nextStatus = 'active';
        nextSuspendedAt = null;
        if (paymentStatus) nextPaymentStatus = paymentStatus;
      }
      historyAction = action;
    } else if (action === 'upgraded' || action === 'downgraded') {
      if (!targetPlan) {
        throw new ApiError(400, 'target planCode is required for plan upgrade or downgrade');
      }
      nextPlanId = targetPlan.id;
      nextMaxStudents = maxStudents ?? targetPlan.default_max_students;
      nextMaxTeachers = maxTeachers ?? targetPlan.max_teachers;
      nextMaxAdmins = maxAdmins ?? targetPlan.max_admins;
      nextMaxStorageMb = maxStorageMb ?? targetPlan.default_max_storage_mb;
      nextBillingCycle = billingCycle ?? targetPlan.billing_cycle;
      nextPricePaise = targetPlan.price_paise;
      nextFeatureFlags = { ...(before?.feature_flags || {}), ...(targetPlan.features || {}) };
      historyAction =
        before && Number(targetPlan.price_paise) < Number(before.plan_price_paise ?? before.price_paise ?? 0)
          ? 'downgraded'
          : action === 'downgraded'
            ? 'downgraded'
            : 'upgraded';
    } else if (action === 'limits_updated') {
      historyAction = 'limits_updated';
    } else if (action === 'custom_pricing') {
      historyAction = 'custom_pricing';
    } else if (action === 'payment_status_updated') {
      historyAction = 'payment_status_updated';
    } else if (status) {
      nextStatus = status;
    }

    if (status && ['active', 'grace', 'limited', 'suspended', 'expired', 'locked', 'pending'].includes(status)) {
      nextStatus = status;
      if (status === 'suspended' || status === 'locked') {
        nextSuspendedAt = nextSuspendedAt || new Date().toISOString();
      } else if (status === 'active') {
        nextSuspendedAt = null;
      }
    }

    if (new Date(nextEndsAt) <= new Date(nextStartsAt)) {
      throw new ApiError(400, 'License endsAt must be after startsAt');
    }

    const upsertRes = await client.query(
      `INSERT INTO school_licenses (
         school_id, plan_id, starts_at, ends_at, grace_ends_at, status,
         max_students, max_teachers, max_admins, max_storage_mb,
         billing_cycle, price_paise, custom_price_paise, payment_status,
         feature_flags, status_reason, suspended_at, updated_by, updated_at
       )
       VALUES (
         $1, $2, $3::timestamptz, $4::timestamptz, $5::timestamptz, $6,
         $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17::timestamptz, $18, NOW()
       )
       ON CONFLICT (school_id) DO UPDATE SET
         plan_id = EXCLUDED.plan_id,
         starts_at = EXCLUDED.starts_at,
         ends_at = EXCLUDED.ends_at,
         grace_ends_at = EXCLUDED.grace_ends_at,
         status = EXCLUDED.status,
         max_students = EXCLUDED.max_students,
         max_teachers = EXCLUDED.max_teachers,
         max_admins = EXCLUDED.max_admins,
         max_storage_mb = EXCLUDED.max_storage_mb,
         billing_cycle = EXCLUDED.billing_cycle,
         price_paise = EXCLUDED.price_paise,
         custom_price_paise = EXCLUDED.custom_price_paise,
         payment_status = EXCLUDED.payment_status,
         feature_flags = EXCLUDED.feature_flags,
         status_reason = EXCLUDED.status_reason,
         suspended_at = EXCLUDED.suspended_at,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING *`,
      [
        schoolId,
        nextPlanId,
        nextStartsAt,
        nextEndsAt,
        nextGrace,
        nextStatus,
        nextMaxStudents,
        nextMaxTeachers,
        nextMaxAdmins,
        nextMaxStorageMb,
        nextBillingCycle,
        nextPricePaise,
        nextCustomPricePaise,
        nextPaymentStatus,
        JSON.stringify(nextFeatureFlags),
        reason,
        nextSuspendedAt,
        platformAdminId,
      ]
    );
    const updated = upsertRes.rows[0];

    await client.query(
      `INSERT INTO license_history (
         school_id, license_id, action, reason, previous_plan_id, new_plan_id,
         previous_snapshot, new_snapshot, changed_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
      [
        schoolId,
        updated.id,
        before ? historyAction : 'created',
        reason,
        before?.plan_id || null,
        updated.plan_id,
        before ? JSON.stringify(before) : null,
        JSON.stringify(updated),
        platformAdminId,
      ]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      schoolId,
      entityType: 'school_license',
      entityId: updated.id,
      action: `platform.license_${before ? historyAction : 'created'}`,
      reason,
      beforeState: before
        ? {
            planId: before.plan_id,
            status: before.status,
            endsAt: before.ends_at,
            maxStudents: before.max_students,
            maxTeachers: before.max_teachers,
            maxAdmins: before.max_admins,
            customPricePaise: before.custom_price_paise,
            paymentStatus: before.payment_status,
          }
        : null,
      afterState: {
        planId: updated.plan_id,
        status: updated.status,
        endsAt: updated.ends_at,
        maxStudents: updated.max_students,
        maxTeachers: updated.max_teachers,
        maxAdmins: updated.max_admins,
        customPricePaise: updated.custom_price_paise,
        paymentStatus: updated.payment_status,
      },
      ipAddress,
    });

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findSchoolLicenseHistory = async (schoolId) => {
  const { rows } = await pool.query(
    `SELECT lh.*, pp.name AS previous_plan_name, np.name AS new_plan_name,
            pa.name AS changed_by_name
     FROM license_history lh
     LEFT JOIN plans pp ON pp.id = lh.previous_plan_id
     LEFT JOIN plans np ON np.id = lh.new_plan_id
     LEFT JOIN platform_admins pa ON pa.id = lh.changed_by
     WHERE lh.school_id = $1
     ORDER BY lh.created_at DESC, lh.id DESC
     LIMIT 100`,
    [schoolId]
  );
  return rows;
};

export const findRenewalRemindersOverview = async () => {
  const [candidatesRes, logsRes] = await Promise.all([
    pool.query(
      `SELECT sl.id AS license_id, sl.school_id, s.name AS school_name, s.code AS school_code,
              COALESCE(s.billing_contact_email, s.email) AS recipient_email,
              sl.status AS license_status, sl.ends_at, sl.payment_status,
              p.name AS plan_name,
              EXISTS (
                SELECT 1 FROM renewal_reminder_logs rrl
                WHERE rrl.license_id = sl.id
                  AND rrl.license_ends_at = sl.ends_at
                  AND rrl.reminder_window_days = CASE
                    WHEN CEIL(EXTRACT(EPOCH FROM (sl.ends_at - NOW())) / 86400.0) <= 1 THEN 1
                    WHEN CEIL(EXTRACT(EPOCH FROM (sl.ends_at - NOW())) / 86400.0) <= 7 THEN 7
                    WHEN CEIL(EXTRACT(EPOCH FROM (sl.ends_at - NOW())) / 86400.0) <= 14 THEN 14
                    ELSE 30
                  END
              ) AS window_notified
       FROM school_licenses sl
       JOIN schools s ON s.id = sl.school_id
       LEFT JOIN plans p ON p.id = sl.plan_id
       WHERE sl.status IN ('active', 'grace', 'limited')
         AND sl.ends_at BETWEEN NOW() AND NOW() + INTERVAL '30 days'
       ORDER BY sl.ends_at ASC`
    ),
    pool.query(
      `SELECT rrl.*, s.name AS school_name, s.code AS school_code
       FROM renewal_reminder_logs rrl
       JOIN schools s ON s.id = rrl.school_id
       ORDER BY rrl.sent_at DESC
       LIMIT 50`
    ),
  ]);

  const due = candidatesRes.rows.map((row) => ({
    ...row,
    reminderWindowDays: computeDueReminderWindow(row.ends_at),
  }));

  return {
    due,
    logs: logsRes.rows,
  };
};

export const dispatchDueRenewalRemindersTx = async ({ platformAdminId, ipAddress = null }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const candidates = await client.query(
      `SELECT sl.id AS license_id, sl.school_id, sl.ends_at,
              s.name AS school_name, s.code AS school_code,
              COALESCE(s.billing_contact_email, s.email) AS recipient_email
       FROM school_licenses sl
       JOIN schools s ON s.id = sl.school_id
       WHERE sl.status IN ('active', 'grace', 'limited')
         AND sl.ends_at BETWEEN NOW() AND NOW() + INTERVAL '30 days'`
    );

    const dispatched = [];
    for (const row of candidates.rows) {
      const windowDays = computeDueReminderWindow(row.ends_at);
      if (!windowDays) continue;

      const ins = await client.query(
        `INSERT INTO renewal_reminder_logs (
           school_id, license_id, reminder_window_days, license_ends_at,
           recipient_email, status, created_by
         )
         VALUES ($1, $2, $3, $4, $5, 'sent', $6)
         ON CONFLICT (license_id, reminder_window_days, license_ends_at) DO NOTHING
         RETURNING *`,
        [
          row.school_id,
          row.license_id,
          windowDays,
          row.ends_at,
          row.recipient_email,
          platformAdminId,
        ]
      );
      if (ins.rows[0]) {
        dispatched.push({
          ...ins.rows[0],
          school_name: row.school_name,
          school_code: row.school_code,
        });
      }
    }

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      entityType: 'renewal_reminder',
      entityId: dispatched[0]?.id || 0,
      action: 'platform.renewal_reminders_dispatched',
      reason: `Dispatched ${dispatched.length} renewal reminder(s) across 30/14/7/1d windows`,
      afterState: { dispatchedCount: dispatched.length },
      ipAddress,
    });

    await client.query('COMMIT');
    return {
      dispatchedCount: dispatched.length,
      dispatched,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
