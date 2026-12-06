import { pool } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { cacheAside, cacheKeys } from '../utils/cache.js';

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
            sl.max_storage_mb,
            sl.feature_flags,
            sl.status_reason
     FROM school_licenses sl
     JOIN plans p ON p.id = sl.plan_id
     WHERE sl.school_id = $1
     LIMIT 1`,
    [schoolId]
  );
  return rows[0] || null;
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

  const features = {
    ...(license.plan_features || {}),
    ...(license.feature_flags || {}),
  };

  if (license.status === 'locked') {
    return {
      allowed: false,
      status: 'locked',
      statusCode: 403,
      message:
        license.status_reason ||
        'School account is locked by platform administration. Contact support.',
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
          `Feature "${featureName}" is disabled on your school's current plan`
        );
      }
      next();
    };
  };
};

export const requireFeature = createRequireFeature();
