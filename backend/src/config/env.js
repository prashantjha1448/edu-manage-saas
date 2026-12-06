const REQUIRED_ENV_VARS = [
  'NEON_DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
];

export const validateEnv = (env = process.env) => {
  const required =
    env.NODE_ENV === 'production'
      ? [...REQUIRED_ENV_VARS, 'CLIENT_URL']
      : REQUIRED_ENV_VARS;

  const missing = required.filter((key) => !env[key] || !String(env[key]).trim());
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (env.NODE_ENV === 'production' && env.ALLOW_DEV_PLATFORM_2FA_BYPASS === 'true') {
    throw new Error('ALLOW_DEV_PLATFORM_2FA_BYPASS cannot be enabled in production');
  }
};
