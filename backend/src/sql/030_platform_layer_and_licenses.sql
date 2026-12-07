-- Platform Owner layer, plans, school licenses, usage/error tracking, and audited support access
-- Note: 028 and 029 were already applied on Neon, so 030 migrates owner rows safely and drops users.is_platform_admin.

CREATE TABLE IF NOT EXISTS platform_admins (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  totp_secret TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_refresh_tokens (
  id BIGSERIAL PRIMARY KEY,
  platform_admin_id INT NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_hash TEXT,
  user_agent TEXT,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_refresh_tokens_admin
  ON platform_refresh_tokens (platform_admin_id, expires_at DESC);

-- Migrate any platform admin row created under 029 into dedicated platform_admins table
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'is_platform_admin'
  ) THEN
    INSERT INTO platform_admins (name, email, password_hash, totp_enabled, is_active)
    SELECT name, LOWER(email), COALESCE(password_hash, ''), TRUE, is_active
    FROM users
    WHERE is_platform_admin = TRUE AND email IS NOT NULL
    ON CONFLICT (email) DO NOTHING;

    ALTER TABLE users DROP COLUMN IF EXISTS is_platform_admin;
  END IF;
END $$;

ALTER TABLE school_inquiries
  DROP CONSTRAINT IF EXISTS school_inquiries_reviewed_by_fkey;

ALTER TABLE school_inquiries
  ADD COLUMN IF NOT EXISTS reviewed_by_platform_admin_id INT
    REFERENCES platform_admins(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS plans (
  id SERIAL PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  default_max_students INT NOT NULL DEFAULT 500 CHECK (default_max_students > 0),
  default_max_storage_mb INT NOT NULL DEFAULT 5120 CHECK (default_max_storage_mb > 0),
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO plans (code, name, description, default_max_students, default_max_storage_mb, features)
VALUES
  (
    'starter',
    'Starter Plan',
    'Core attendance, academics, parent communication, and school branding.',
    500,
    5120,
    '{"attendance": true, "academics": true, "fees": true, "transport": true, "notifications": true, "custom_website": true}'::jsonb
  ),
  (
    'growth',
    'Growth Plan',
    'Multi-wing school operations with expanded student and media storage limits.',
    2000,
    25600,
    '{"attendance": true, "academics": true, "fees": true, "transport": true, "notifications": true, "custom_website": true, "analytics": true}'::jsonb
  ),
  (
    'enterprise',
    'Enterprise Plan',
    'High-scale campus group operations with custom domain and priority support.',
    10000,
    102400,
    '{"attendance": true, "academics": true, "fees": true, "transport": true, "notifications": true, "custom_website": true, "analytics": true, "priority_support": true}'::jsonb
  )
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS school_licenses (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  plan_id INT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  grace_ends_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'grace', 'expired', 'locked', 'limited')),
  max_students INT NOT NULL CHECK (max_students > 0),
  max_storage_mb INT NOT NULL CHECK (max_storage_mb > 0),
  feature_flags JSONB NOT NULL DEFAULT '{}'::jsonb,
  status_reason TEXT,
  updated_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at),
  CHECK (grace_ends_at IS NULL OR grace_ends_at >= ends_at)
);

CREATE INDEX IF NOT EXISTS idx_school_licenses_status_ends
  ON school_licenses (status, ends_at);

-- Backfill starter active license for pre-existing schools so tenant enforcement works seamlessly
INSERT INTO school_licenses (
  school_id, plan_id, starts_at, ends_at, grace_ends_at, status,
  max_students, max_storage_mb, feature_flags, status_reason
)
SELECT
  s.id,
  p.id,
  NOW(),
  NOW() + INTERVAL '365 days',
  NOW() + INTERVAL '372 days',
  'active',
  p.default_max_students,
  p.default_max_storage_mb,
  p.features,
  'Initial starter license assigned during 030 migration'
FROM schools s
CROSS JOIN LATERAL (
  SELECT id, default_max_students, default_max_storage_mb, features
  FROM plans
  WHERE code = 'starter'
  LIMIT 1
) p
ON CONFLICT (school_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS support_access_logs (
  id BIGSERIAL PRIMARY KEY,
  platform_admin_id INT NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  target_resource VARCHAR(150) NOT NULL,
  reason TEXT NOT NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_access_logs_school
  ON support_access_logs (school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS usage_snapshots (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,
  active_students INT NOT NULL DEFAULT 0 CHECK (active_students >= 0),
  active_teachers INT NOT NULL DEFAULT 0 CHECK (active_teachers >= 0),
  active_staff INT NOT NULL DEFAULT 0 CHECK (active_staff >= 0),
  api_requests_count INT NOT NULL DEFAULT 0 CHECK (api_requests_count >= 0),
  storage_used_mb NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (storage_used_mb >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_usage_snapshots_school_date
  ON usage_snapshots (school_id, snapshot_date DESC);

CREATE TABLE IF NOT EXISTS error_events (
  id BIGSERIAL PRIMARY KEY,
  school_id INT REFERENCES schools(id) ON DELETE SET NULL,
  route VARCHAR(255) NOT NULL,
  method VARCHAR(16) NOT NULL,
  status_code INT NOT NULL CHECK (status_code >= 400 AND status_code <= 599),
  message TEXT NOT NULL,
  request_id VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_error_events_school_created
  ON error_events (school_id, created_at DESC);
