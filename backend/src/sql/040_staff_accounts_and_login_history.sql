-- Phase 1B: Staff accounts lifecycle, session/device tracking, append-only login history, and structured audit logs
-- Depends on 008_global_users_and_roles.sql, 013_refresh_tokens.sql, 014_audit_logs.sql, 034_admin_invitations_and_transfer.sql, 039_plan_gating_and_dynamic_rbac.sql

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('invited', 'active', 'suspended')),
  ADD COLUMN IF NOT EXISTS primary_school_id INT REFERENCES schools(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS employee_code VARCHAR(40),
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_login_ip VARCHAR(64),
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_by INT REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
  ADD COLUMN IF NOT EXISTS force_logout_after TIMESTAMPTZ;

UPDATE users
SET account_status = CASE
  WHEN is_active = FALSE THEN 'suspended'
  WHEN onboarding_status = 'invited' THEN 'invited'
  ELSE 'active'
END
WHERE account_status = 'active'
  AND (is_active = FALSE OR onboarding_status = 'invited');

ALTER TABLE refresh_tokens
  ADD COLUMN IF NOT EXISTS session_id UUID,
  ADD COLUMN IF NOT EXISTS school_id INT REFERENCES schools(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS browser VARCHAR(80),
  ADD COLUMN IF NOT EXISTS os VARCHAR(80),
  ADD COLUMN IF NOT EXISTS device_type VARCHAR(40),
  ADD COLUMN IF NOT EXISTS approx_location VARCHAR(120),
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_session_id
  ON refresh_tokens (session_id)
  WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active_expires
  ON refresh_tokens (user_id, revoked_at, expires_at DESC);

CREATE TABLE IF NOT EXISTS login_history (
  id BIGSERIAL PRIMARY KEY,
  school_id INT REFERENCES schools(id) ON DELETE SET NULL,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  identifier_attempted VARCHAR(180),
  status VARCHAR(16) NOT NULL CHECK (status IN ('success', 'failed')),
  failure_reason VARCHAR(120),
  ip_address VARCHAR(64),
  approx_location VARCHAR(120),
  user_agent TEXT,
  browser VARCHAR(80),
  os VARCHAR(80),
  device_type VARCHAR(40),
  session_id UUID,
  client_type VARCHAR(16) NOT NULL DEFAULT 'web',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_history_school_created
  ON login_history (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_login_history_user_created
  ON login_history (user_id, created_at DESC);

ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS severity VARCHAR(16) NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'critical')),
  ADD COLUMN IF NOT EXISTS summary TEXT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_school_severity_created
  ON audit_logs (school_id, severity, created_at DESC);
