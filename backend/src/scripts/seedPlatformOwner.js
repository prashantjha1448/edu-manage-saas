import 'dotenv/config';
import { pathToFileURL } from 'url';
import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';
import { generateTotpSecret } from '../utils/totp.js';

export const seedPlatformOwner = async ({ env = process.env, db = pool } = {}) => {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run demo platform-owner seed in production');
  }

  const email = (env.PLATFORM_OWNER_EMAIL || 'owner@schoolhub.example').toLowerCase();
  const password = env.DEMO_SEED_PASSWORD || 'DemoPass@123';
  const passwordHash = await bcrypt.hash(password, 10);
  const totpSecret = env.PLATFORM_OWNER_TOTP_SECRET || generateTotpSecret();

  const existing = await db.query(
    `SELECT id, totp_secret FROM platform_admins WHERE LOWER(email) = $1 LIMIT 1`,
    [email]
  );

  if (existing.rows[0]) {
    await db.query(
      `UPDATE platform_admins
       SET name = 'Platform Owner',
           password_hash = $2,
           totp_secret = COALESCE(totp_secret, $3),
           totp_enabled = TRUE,
           is_active = TRUE,
           updated_at = NOW()
       WHERE id = $1`,
      [existing.rows[0].id, passwordHash, totpSecret]
    );
    console.log(`Updated Platform Owner account in platform_admins: ${email}`);
    return { id: existing.rows[0].id, email };
  }

  const inserted = await db.query(
    `INSERT INTO platform_admins (name, email, password_hash, totp_secret, totp_enabled, is_active)
     VALUES ('Platform Owner', $1, $2, $3, TRUE, TRUE)
     RETURNING id`,
    [email, passwordHash, totpSecret]
  );
  console.log(`Seeded Platform Owner account in platform_admins: ${email}`);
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
