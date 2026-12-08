const hasNonEmpty = (value) => Boolean(value && String(value).trim() !== '');

export const getPostgresConnectionString = (env = process.env) =>
  (hasNonEmpty(env.DATABASE_URL) ? String(env.DATABASE_URL).trim() : '') ||
  (hasNonEmpty(env.NEON_DATABASE_URL) ? String(env.NEON_DATABASE_URL).trim() : '');

const BASE_JWT_ENV_VARS = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
];

const PROD_REQUIRED_ENV_VARS = [
  'MONGODB_URI',
  'REDIS_URL',
  'PLATFORM_JWT_SECRET',
  'PLATFORM_JWT_REFRESH_SECRET',
  'CLIENT_URL',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
];

export const validateEnv = (env = process.env) => {
  const isProduction = env.NODE_ENV === 'production';

  if (isProduction && env.ALLOW_DEV_PLATFORM_2FA_BYPASS === 'true') {
    throw new Error('ALLOW_DEV_PLATFORM_2FA_BYPASS cannot be enabled in production');
  }

  if (
    isProduction &&
    ((env.PLATFORM_JWT_SECRET && env.PLATFORM_JWT_SECRET === env.JWT_ACCESS_SECRET) ||
      (env.PLATFORM_JWT_REFRESH_SECRET &&
        env.PLATFORM_JWT_REFRESH_SECRET === env.JWT_REFRESH_SECRET))
  ) {
    throw new Error(
      'PLATFORM_JWT_SECRET and PLATFORM_JWT_REFRESH_SECRET must be distinct from school JWT secrets in production'
    );
  }

  const missing = [];
  if (!getPostgresConnectionString(env)) {
    missing.push('DATABASE_URL/NEON_DATABASE_URL');
  }
  for (const key of BASE_JWT_ENV_VARS) {
    if (!hasNonEmpty(env[key])) {
      missing.push(key);
    }
  }

  if (isProduction) {
    for (const key of PROD_REQUIRED_ENV_VARS) {
      if (!hasNonEmpty(env[key])) {
        missing.push(key);
      }
    }

    const emailProvider = String(env.EMAIL_PROVIDER || '').trim().toLowerCase();
    if (emailProvider === 'console') {
      throw new Error('EMAIL_PROVIDER cannot be "console" in production');
    }

    const usingSmtp =
      emailProvider === 'smtp' ||
      (!hasNonEmpty(env.RESEND_API_KEY) && hasNonEmpty(env.SMTP_HOST));

    if (usingSmtp) {
      for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) {
        if (!hasNonEmpty(env[key])) {
          missing.push(key);
        }
      }
      if (!hasNonEmpty(env.EMAIL_FROM) && !hasNonEmpty(env.SMTP_USER)) {
        missing.push('EMAIL_FROM');
      }
    } else {
      if (!hasNonEmpty(env.RESEND_API_KEY)) {
        missing.push('RESEND_API_KEY (or SMTP_HOST, SMTP_USER, SMTP_PASS)');
      }
      if (!hasNonEmpty(env.EMAIL_FROM)) {
        missing.push('EMAIL_FROM');
      }
    }
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }
};
