import 'dotenv/config';
import { pathToFileURL } from 'url';
import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';

export const seedPlatformOwner = async ({ env = process.env, db = pool } = {}) => {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run demo platform-owner seed in production');
  }

  const email = (env.PLATFORM_OWNER_EMAIL || 'owner@educampus.in').toLowerCase();
  const phone = env.PLATFORM_OWNER_PHONE || '+919999000001';
  const password = env.DEMO_SEED_PASSWORD || 'DemoPass@123';
  const passwordHash = await bcrypt.hash(password, 10);

  const existing = await db.query(
    `SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
    [email]
  );

  if (existing.rows[0]) {
    await db.query(
      `UPDATE users
       SET name = 'Platform Owner', phone = $2, password_hash = $3, is_active = TRUE, is_platform_admin = TRUE
       WHERE id = $1`,
      [existing.rows[0].id, phone, passwordHash]
    );
    console.log(`Updated Platform Owner account: ${email}`);
    return { id: existing.rows[0].id, email };
  }

  const inserted = await db.query(
    `INSERT INTO users (name, email, phone, password_hash, is_active, is_platform_admin)
     VALUES ('Platform Owner', $1, $2, $3, TRUE, TRUE)
     RETURNING id`,
    [email, phone, passwordHash]
  );
  console.log(`Seeded Platform Owner account: ${email}`);
  return { id: inserted.rows[0].id, email };
};

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  seedPlatformOwner()
    .then(async () => {
      await pool.end();
    })
    .catch(async (err) => {
      console.error('Platform owner seed failed:', err.message);
      await pool.end();
      process.exit(1);
    });
}
