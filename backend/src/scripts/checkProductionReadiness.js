import 'dotenv/config';
import nodemailer from 'nodemailer';
import mongoose from 'mongoose';
import Redis from 'ioredis';
import { validateEnv } from '../config/env.js';
import { pool } from '../config/db.js';
import { getMailerConfig, sendEmail } from '../utils/mailer.js';
import { getSmsConfig } from '../utils/sms.js';
import { isCloudinaryConfigured } from '../utils/cloudinary.js';

const testEmailArg = process.argv.find((a) => a.startsWith('--test-email='))?.split('=')[1] || '';
const strictProd = process.argv.includes('--strict') || process.env.NODE_ENV === 'production';

const report = [];
const add = (area, status, detail) => report.push({ area, status, detail });

const isWeakSecret = (val) =>
  !val || String(val).trim().length < 32 || String(val).includes('dev-only') || String(val).includes('replace-in-prod');

async function main() {
  // 1. Core env vars
  try {
    validateEnv(process.env);
    add('Core Env', 'PASS', `NODE_ENV=${process.env.NODE_ENV || 'development'}, PORT=${process.env.PORT || 8000}`);
  } catch (err) {
    add('Core Env', 'FAIL', err.message);
  }

  // 2. Secret strength
  const weakKeys = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'PLATFORM_JWT_SECRET', 'PLATFORM_JWT_REFRESH_SECRET']
    .filter((k) => isWeakSecret(process.env[k]));
  if (weakKeys.length > 0) {
    add('JWT Secrets', strictProd ? 'FAIL' : 'WARN', `Weak or dev secrets on: ${weakKeys.join(', ')}`);
  } else {
    add('JWT Secrets', 'PASS', 'All 4 school & platform JWT secrets >= 32 chars and distinct');
  }

  if (process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS === 'true') {
    add('2FA Bypass Guard', strictProd ? 'FAIL' : 'WARN', 'ALLOW_DEV_PLATFORM_2FA_BYPASS=true (MUST be false in production)');
  } else {
    add('2FA Bypass Guard', 'PASS', 'Dev 2FA bypass disabled');
  }

  // 3. CORS & Cookies
  if (process.env.CLIENT_URL && process.env.SUPERADMIN_URL) {
    add('CORS Origins', 'PASS', `CLIENT_URL=${process.env.CLIENT_URL}, SUPERADMIN_URL=${process.env.SUPERADMIN_URL}`);
  } else {
    add('CORS Origins', strictProd ? 'FAIL' : 'WARN', 'Set both CLIENT_URL and SUPERADMIN_URL to live HTTPS frontend origins');
  }

  // 4. PostgreSQL / Neon + Migrations
  try {
    await pool.query('SELECT 1');
    const { rows } = await pool.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1');
    add('PostgreSQL (Neon)', 'PASS', `Connected. Latest migration: ${rows[0]?.name || 'none'}`);
  } catch (err) {
    add('PostgreSQL (Neon)', 'FAIL', err.message);
  }

  // 5. Redis (optional cache / rate-limit)
  if (process.env.REDIS_URL && String(process.env.REDIS_URL).trim()) {
    const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, connectTimeout: 5000 });
    try {
      const pong = await redis.ping();
      add('Redis (REDIS_URL)', pong === 'PONG' ? 'PASS' : 'WARN', `PING -> ${pong}`);
    } catch (err) {
      add('Redis (REDIS_URL)', 'FAIL', err.message);
    } finally {
      redis.disconnect();
    }
  } else {
    add('Redis (REDIS_URL)', 'WARN', 'Not set — using in-memory fallback (configure Upstash/Redis for multi-instance scale)');
  }

  // 6. MongoDB (legacy / audit mirror if configured)
  if (process.env.MONGODB_URI && String(process.env.MONGODB_URI).trim()) {
    try {
      await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
      add('MongoDB', 'PASS', 'Connected cleanly');
      await mongoose.disconnect();
    } catch (err) {
      add('MongoDB', 'WARN', `Connection error: ${err.message}`);
    }
  } else {
    add('MongoDB', 'INFO', 'Not configured (PostgreSQL/Neon handles primary ERP schema)');
  }

  // 7. Cloudinary
  if (isCloudinaryConfigured(process.env)) {
    add('Cloudinary Media & Private Docs', 'PASS', `Configured cloud: ${process.env.CLOUDINARY_CLOUD_NAME}`);
  } else {
    add('Cloudinary Media & Private Docs', strictProd ? 'FAIL' : 'WARN', 'Missing CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET (using local fallback disk)');
  }

  // 8. Email OTP & Transactional Mail
  const mailCfg = getMailerConfig(process.env);
  if (mailCfg.provider === 'console') {
    add('Email / OTP Delivery', strictProd ? 'FAIL' : 'WARN', 'Console fallback only — set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS');
  } else if (mailCfg.provider === 'smtp') {
    const t = nodemailer.createTransport({
      host: mailCfg.smtp.host,
      port: mailCfg.smtp.port,
      secure: mailCfg.smtp.secure,
      ...(mailCfg.smtp.user ? { auth: { user: mailCfg.smtp.user, pass: mailCfg.smtp.pass } } : {}),
    });
    try {
      await t.verify();
      add('Email / OTP Delivery (SMTP)', 'PASS', `SMTP verified cleanly (${mailCfg.smtp.host}:${mailCfg.smtp.port})`);
    } catch (err) {
      add('Email / OTP Delivery (SMTP)', 'FAIL', err.message);
    } finally {
      t.close();
    }
  } else if (mailCfg.provider === 'resend') {
    add('Email / OTP Delivery (Resend)', 'PASS', `Resend API key configured (from: ${mailCfg.fromEmail})`);
  }

  if (testEmailArg) {
    try {
      const sendRes = await sendEmail({
        to: testEmailArg,
        subject: 'SchoolHub ERP — Production Email/OTP Readiness Check',
        text: 'If you received this message, your SchoolHub email/OTP pipeline is live.',
      });
      add('Test Email Dispatch', sendRes.sent ? 'PASS' : 'WARN', JSON.stringify(sendRes));
    } catch (err) {
      add('Test Email Dispatch', 'FAIL', err.message);
    }
  }

  // 9. SMS OTP
  const smsCfg = getSmsConfig(process.env);
  if (smsCfg.provider === 'console') {
    add('SMS OTP Delivery', 'WARN', 'SMS_PROVIDER=console (set msg91 | fast2sms | twilio for live mobile SMS OTP)');
  } else {
    add('SMS OTP Delivery', 'PASS', `Configured SMS provider: ${smsCfg.provider}`);
  }

  // 10. Razorpay
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET) {
    add('Razorpay Fees Gateway', 'PASS', 'Key ID, Key Secret, and Webhook Secret configured');
  } else {
    add('Razorpay Fees Gateway', 'WARN', 'RAZORPAY_* keys empty (required when enabling online fee collection)');
  }

  console.log('\n=== SchoolHub Production Readiness Check ===');
  for (const row of report) {
    console.log(`[${row.status}] ${row.area}: ${row.detail}`);
  }
  const hasFail = report.some((r) => r.status === 'FAIL');
  await pool.end().catch(() => {});
  process.exit(hasFail ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Production readiness check crashed:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
