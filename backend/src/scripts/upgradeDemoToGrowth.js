import 'dotenv/config';
import { pool } from '../config/db.js';
import { cacheKeys, invalidateCache } from '../utils/cache.js';
import { ensureSchoolRbacSeeded } from '../middlewares/rbac.middleware.js';

const DEMO_CODE = (process.env.DEMO_SCHOOL_CODE || 'CHH-DEMO').trim();

async function run() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('upgradeDemoToGrowth.js is a dev-only script and cannot run in production.');
  }

  const { rows: schools } = await pool.query(
    `SELECT id, name, code FROM schools WHERE UPPER(code) = UPPER($1) LIMIT 1`,
    [DEMO_CODE]
  );
  const school = schools[0];
  if (!school) {
    throw new Error(`Demo school "${DEMO_CODE}" not found.`);
  }

  const { rows: plans } = await pool.query(
    `SELECT id, code, name, default_max_students, default_max_storage_mb
     FROM plans
     WHERE code = 'growth' AND is_active = TRUE
     LIMIT 1`
  );
  const growthPlan = plans[0];
  if (!growthPlan) {
    throw new Error('Growth plan not found in plans table.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: existingLic } = await client.query(
      `SELECT id FROM school_licenses WHERE school_id = $1 ORDER BY id DESC LIMIT 1`,
      [school.id]
    );

    if (existingLic[0]) {
      await client.query(
        `UPDATE school_licenses
         SET plan_id = $2,
             status = 'active',
             ends_at = GREATEST(ends_at, NOW() + INTERVAL '365 days'),
             max_students = GREATEST(COALESCE(max_students, 0), $3),
             max_teachers = GREATEST(COALESCE(max_teachers, 0), 80),
             max_admins = GREATEST(COALESCE(max_admins, 0), 10),
             max_storage_mb = GREATEST(COALESCE(max_storage_mb, 0), $4)
         WHERE id = $1`,
        [
          existingLic[0].id,
          growthPlan.id,
          growthPlan.default_max_students,
          growthPlan.default_max_storage_mb,
        ]
      );
    } else {
      await client.query(
        `INSERT INTO school_licenses
          (school_id, plan_id, starts_at, ends_at, status, max_students, max_teachers, max_admins, max_storage_mb)
         VALUES ($1, $2, NOW(), NOW() + INTERVAL '365 days', 'active', $3, 80, 10, $4)`,
        [school.id, growthPlan.id, growthPlan.default_max_students, growthPlan.default_max_storage_mb]
      );
    }

    await ensureSchoolRbacSeeded(school.id, client);
    await client.query('COMMIT');
    await invalidateCache(cacheKeys.schoolLicense(school.id));

    console.log(
      `[DEV SEED] Upgraded demo school "${school.name}" (${school.code}, id=${school.id}) to "${growthPlan.name}" (${growthPlan.code}).`
    );
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('[DEV SEED FAILED]', err);
  process.exit(1);
});
