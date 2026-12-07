import { pool } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { cacheAside, cacheKeys } from '../utils/cache.js';

export const computeEffectiveModules = ({
  planFeatures = {},
  licenseFeatureFlags = {},
  registryModules = [],
  planModuleOverrides = [],
  schoolModuleOverrides = [],
  now = new Date(),
} = {}) => {
  const effective = {
    ...(planFeatures || {}),
    ...(licenseFeatureFlags || {}),
  };

  for (const pm of planModuleOverrides || []) {
    effective[pm.module_code] = Boolean(pm.is_enabled);
  }

  for (const [k, v] of Object.entries(licenseFeatureFlags || {})) {
    effective[k] = Boolean(v);
  }

  for (const ov of schoolModuleOverrides || []) {
    effective[ov.module_code] = Boolean(ov.is_enabled);
  }

  if (Array.isArray(registryModules) && registryModules.length > 0) {
    const regMap = new Map(registryModules.map((m) => [m.code, m]));
    for (const mod of registryModules) {
      if (
        !mod.is_active ||
        mod.availability_status === 'disabled' ||
        (mod.availability_status === 'scheduled' &&
          mod.release_at &&
          new Date(mod.release_at) > now)
      ) {
        effective[mod.code] = false;
      }
    }
    for (const mod of registryModules) {
      if (effective[mod.code] && mod.depends_on) {
        const depActive = Boolean(effective[mod.depends_on]);
        const depReg = regMap.get(mod.depends_on);
        if (!depActive || (depReg && !depReg.is_active)) {
          effective[mod.code] = false;
        }
      }
    }
  }

  return effective;
};

export const fetchSchoolLicenseFromDb = async (schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT sl.id,
            sl.school_id,
            sl.plan_id,
            p.code AS plan_code,
            p.name AS plan_name,
            p.features AS plan_features,
            sl.starts_at,
            sl.ends_at,
            sl.grace_ends_at,
            sl.status,
            sl.max_students,
            sl.max_teachers,
            sl.max_admins,
            sl.max_storage_mb,
            sl.billing_cycle,
            sl.price_paise,
            sl.custom_price_paise,
            sl.payment_status,
            sl.feature_flags,
            sl.status_reason
     FROM school_licenses sl
     JOIN plans p ON p.id = sl.plan_id
     WHERE sl.school_id = $1
     LIMIT 1`,
    [schoolId]
  );
  const license = rows[0];
  if (!license) return null;

  const [modsRes, planModsRes, schoolModsRes] = await Promise.all([
    db.query(
      `SELECT code, availability_status, release_at, depends_on, is_active FROM modules`
    ),
    db.query(`SELECT module_code, is_enabled FROM plan_modules WHERE plan_id = $1`, [
      license.plan_id,
    ]),
    db.query(
      `SELECT module_code, is_enabled FROM school_module_overrides WHERE school_id = $1`,
      [schoolId]
    ),
  ]);

  return {
    ...license,
    registryModules: modsRes.rows,
    planModuleOverrides: planModsRes.rows,
    schoolModuleOverrides: schoolModsRes.rows,
  };
};

export const evaluateLicenseRecord = (license, now = new Date()) => {
  if (!license) {
    return {
      allowed: false,
      status: 'missing',
      statusCode: 403,
      message: 'No active license assigned for this school. Contact platform support.',
    };
  }

  const features = computeEffectiveModules({
    planFeatures: license.plan_features,
    licenseFeatureFlags: license.feature_flags,
    registryModules: license.registryModules,
    planModuleOverrides: license.planModuleOverrides,
    schoolModuleOverrides: license.schoolModuleOverrides,
    now,
  });

  if (license.status === 'locked' || license.status === 'suspended') {
    return {
      allowed: false,
      status: license.status,
      statusCode: 403,
      message:
        license.status_reason ||
        `School account is ${license.status} by platform administration. Contact support.`,
      license: { ...license, features },
    };
  }

  if (license.status === 'pending') {
    return {
      allowed: false,
      status: 'pending',
      statusCode: 403,
      message:
        license.status_reason || 'School license is pending activation by platform administration.',
      license: { ...license, features },
    };
  }

  const startsAt = new Date(license.starts_at);
  const endsAt = new Date(license.ends_at);
  const graceEndsAt = license.grace_ends_at ? new Date(license.grace_ends_at) : null;

  if (startsAt > now) {
    return {
      allowed: false,
      status: 'not_started',
      statusCode: 403,
      message: 'School license is not active yet.',
      license: { ...license, features },
    };
  }

  if (license.status === 'expired') {
    return {
      allowed: false,
      status: 'expired',
      statusCode: 403,
      message:
        license.status_reason ||
        'School license has expired. Please renew your subscription to restore access.',
      license: { ...license, features },
    };
  }

  if (endsAt < now) {
    if (graceEndsAt && graceEndsAt >= now) {
      return {
        allowed: true,
        status: 'grace',
        warningHeader: 'grace',
        expiresAt: graceEndsAt.toISOString(),
        license: { ...license, status: 'grace', features },
      };
    }
    return {
      allowed: false,
      status: 'expired',
      statusCode: 403,
      message:
        license.status_reason ||
        'School license has expired. Please renew your subscription to restore access.',
      license: { ...license, status: 'expired', features },
    };
  }

  if (license.status === 'grace') {
    return {
      allowed: true,
      status: 'grace',
      warningHeader: 'grace',
      expiresAt: (graceEndsAt || endsAt).toISOString(),
      license: { ...license, features },
    };
  }

  if (license.status === 'limited') {
    return {
      allowed: true,
      status: 'limited',
      warningHeader: 'limited',
      expiresAt: endsAt.toISOString(),
      license: { ...license, features },
    };
  }

  return {
    allowed: true,
    status: 'active',
    expiresAt: endsAt.toISOString(),
    license: { ...license, features },
  };
};

export const evaluateSeatLimit = ({ limit, currentCount, seatType }) => {
  if (limit === null || limit === undefined) return { allowed: true };
  const numericLimit = Number(limit);
  const numericCount = Number(currentCount || 0);
  if (Number.isInteger(numericLimit) && numericLimit > 0 && numericCount >= numericLimit) {
    const label = seatType.charAt(0).toUpperCase() + seatType.slice(1);
    return {
      allowed: false,
      message: `${label} license limit reached (${numericCount}/${numericLimit}). Upgrade your subscription plan or limits.`,
    };
  }
  return { allowed: true };
};

export const assertSchoolSeatLimitTx = async (
  db,
  { schoolId, seatType, targetUserId = null }
) => {
  const licRes = await db.query(
    `SELECT max_students, max_teachers, max_admins
     FROM school_licenses
     WHERE school_id = $1
     LIMIT 1`,
    [schoolId]
  );
  const license = licRes.rows[0];
  if (!license) return;

  let currentCount = 0;
  let limit = null;

  if (seatType === 'student') {
    limit = license.max_students;
    const countRes = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM students WHERE school_id = $1 AND status = 'active'`,
      [schoolId]
    );
    currentCount = countRes.rows[0]?.cnt || 0;
  } else if (seatType === 'teacher') {
    limit = license.max_teachers;
    const countRes = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM teachers WHERE school_id = $1 AND status = 'active'`,
      [schoolId]
    );
    currentCount = countRes.rows[0]?.cnt || 0;
  } else if (seatType === 'admin') {
    limit = license.max_admins;
    if (targetUserId) {
      const existing = await db.query(
        `SELECT 1 FROM user_school_roles WHERE school_id = $1 AND user_id = $2 AND role = 'admin' AND is_active = TRUE LIMIT 1`,
        [schoolId, targetUserId]
      );
      if (existing.rows[0]) return;
    }
    const countRes = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM user_school_roles WHERE school_id = $1 AND role = 'admin' AND is_active = TRUE`,
      [schoolId]
    );
    currentCount = countRes.rows[0]?.cnt || 0;
  }

  const verdict = evaluateSeatLimit({ limit, currentCount, seatType });
  if (!verdict.allowed) {
    throw new ApiError(403, verdict.message);
  }
};

export const createRequireActiveLicense = (
  deps = { fetchSchoolLicenseFromDb, cacheAside }
) => {
  return async (req, res, next) => {
    const schoolId = Number(req.schoolId ?? req.params?.schoolId);
    if (!Number.isInteger(schoolId) || schoolId <= 0) {
      throw new ApiError(400, 'Valid schoolId is required for license check');
    }

    const fetcher = () => deps.fetchSchoolLicenseFromDb(schoolId);
    const cacheFn = deps.cacheAside || cacheAside;
    const license = await cacheFn({
      key: cacheKeys.schoolLicense(schoolId),
      ttlSeconds: 60,
      fetcher,
    });

    const verdict = evaluateLicenseRecord(license);
    if (!verdict.allowed) {
      throw new ApiError(verdict.statusCode, verdict.message);
    }

    if (verdict.warningHeader) {
      res.set('X-License-Warning', verdict.warningHeader);
      if (verdict.expiresAt) {
        res.set('X-License-Expires-At', verdict.expiresAt);
      }
    }

    req.schoolLicense = verdict.license;
    next();
  };
};

export const requireActiveLicense = createRequireActiveLicense();

export const createRequireFeature = (licenseMw = requireActiveLicense) => {
  return (featureName) => {
    return async (req, res, next) => {
      if (!req.schoolLicense) {
        await new Promise((resolve, reject) => {
          Promise.resolve(licenseMw(req, res, (err) => (err ? reject(err) : resolve()))).catch(
            reject
          );
        });
      }

      if (!req.schoolLicense?.features?.[featureName]) {
        throw new ApiError(
          403,
          `Module "${featureName}" is disabled on your school's current license or plan`
        );
      }
      next();
    };
  };
};

export const requireFeature = createRequireFeature();
export const requireModule = requireFeature;
