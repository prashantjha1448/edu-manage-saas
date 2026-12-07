-- Phase 4: Secure passwordless school admin invitations (SHA-256, 48h, single-use), mandatory TOTP 2FA, recovery, and audited primary admin transfer
-- Depends on 008_global_users_and_roles.sql, 013_refresh_tokens.sql, 032_school_verification_documents_audit.sql, and 033_plans_modules_license_history.sql

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS totp_secret TEXT,
  ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS must_setup_2fa BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS onboarding_status VARCHAR(24) NOT NULL DEFAULT 'active'
    CHECK (onboarding_status IN ('invited', 'pending_2fa', 'active', 'recovery_pending')),
  ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS password_reset_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_reset_expires_at TIMESTAMPTZ;

UPDATE users
SET must_setup_2fa = TRUE
WHERE id IN (
  SELECT DISTINCT user_id FROM user_school_roles WHERE role = 'admin' AND is_active = TRUE
)
  AND totp_enabled = FALSE;

ALTER TABLE schools
  ADD COLUMN IF NOT EXISTS primary_admin_user_id INT REFERENCES users(id) ON DELETE SET NULL;

UPDATE schools s
SET primary_admin_user_id = sub.user_id
FROM (
  SELECT DISTINCT ON (school_id) school_id, user_id
  FROM user_school_roles
  WHERE role = 'admin' AND is_active = TRUE
  ORDER BY school_id, created_at ASC
) sub
WHERE s.id = sub.school_id
  AND s.primary_admin_user_id IS NULL;

CREATE TABLE IF NOT EXISTS school_admin_invitations (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  invited_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL,
  phone VARCHAR(20),
  designation VARCHAR(80) NOT NULL DEFAULT 'School Administrator',
  is_primary_admin BOOLEAN NOT NULL DEFAULT FALSE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  invited_by_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_sai_school_created
  ON school_admin_invitations (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sai_email_active
  ON school_admin_invitations (LOWER(email), expires_at DESC)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS admin_recovery_and_transfer_logs (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL
    CHECK (event_type IN (
      'invite_sent',
      'invite_revoked',
      'invite_accepted',
      '2fa_recovery_approved',
      'password_reset_requested',
      'password_reset_completed',
      'primary_admin_transferred'
    )),
  from_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  to_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  performed_by_platform_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  verification_method VARCHAR(80),
  reason TEXT NOT NULL,
  revoked_sessions_count INT NOT NULL DEFAULT 0,
  warning_fewer_than_two_admins BOOLEAN NOT NULL DEFAULT FALSE,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_artl_school_created
  ON admin_recovery_and_transfer_logs (school_id, created_at DESC);
