-- Phase 5: Platform Staff RBAC, GST Invoices & Refunds, Support Ticket Conversations, Announcements & System Settings
-- Depends on 030_platform_layer_and_licenses.sql, 031_superadmin_billing_tickets_managers.sql, 032_school_verification_documents_audit.sql, 033_plans_modules_license_history.sql, and 034_admin_invitations_and_transfer.sql

ALTER TABLE platform_admins
  ADD COLUMN IF NOT EXISTS role VARCHAR(32) NOT NULL DEFAULT 'owner'
    CHECK (role IN (
      'owner',
      'super_admin',
      'verification_manager',
      'billing_manager',
      'support_manager',
      'technical_admin'
    )),
  ADD COLUMN IF NOT EXISTS created_by INT REFERENCES platform_admins(id) ON DELETE SET NULL;

ALTER TABLE school_billing_history
  ADD COLUMN IF NOT EXISTS taxable_amount_paise BIGINT CHECK (taxable_amount_paise IS NULL OR taxable_amount_paise >= 0),
  ADD COLUMN IF NOT EXISTS gst_rate_bps INT NOT NULL DEFAULT 1800 CHECK (gst_rate_bps >= 0 AND gst_rate_bps <= 5000),
  ADD COLUMN IF NOT EXISTS cgst_paise BIGINT NOT NULL DEFAULT 0 CHECK (cgst_paise >= 0),
  ADD COLUMN IF NOT EXISTS sgst_paise BIGINT NOT NULL DEFAULT 0 CHECK (sgst_paise >= 0),
  ADD COLUMN IF NOT EXISTS igst_paise BIGINT NOT NULL DEFAULT 0 CHECK (igst_paise >= 0),
  ADD COLUMN IF NOT EXISTS sac_code VARCHAR(16) NOT NULL DEFAULT '998314',
  ADD COLUMN IF NOT EXISTS school_gstin VARCHAR(20),
  ADD COLUMN IF NOT EXISTS platform_gstin VARCHAR(20),
  ADD COLUMN IF NOT EXISTS refund_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (refund_amount_paise >= 0 AND refund_amount_paise <= amount_paise),
  ADD COLUMN IF NOT EXISTS refund_reference VARCHAR(120),
  ADD COLUMN IF NOT EXISTS refund_reason TEXT,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_by INT REFERENCES platform_admins(id) ON DELETE SET NULL;

ALTER TABLE support_tickets
  ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS support_ticket_messages (
  id BIGSERIAL PRIMARY KEY,
  ticket_id BIGINT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_type VARCHAR(20) NOT NULL CHECK (sender_type IN ('platform_admin', 'school_user')),
  sender_platform_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  sender_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  sender_name VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  is_internal_note BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stm_ticket_created
  ON support_ticket_messages (ticket_id, created_at ASC);

CREATE TABLE IF NOT EXISTS platform_announcements (
  id BIGSERIAL PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  body TEXT NOT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'maintenance', 'release')),
  target_scope VARCHAR(24) NOT NULL DEFAULT 'all_schools'
    CHECK (target_scope IN ('all_schools', 'active_schools', 'specific_schools')),
  target_school_ids INT[] NOT NULL DEFAULT '{}'::int[],
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_platform_announcements_active
  ON platform_announcements (is_published, starts_at DESC);

CREATE TABLE IF NOT EXISTS platform_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  platform_legal_name VARCHAR(180) NOT NULL DEFAULT 'SchoolHub Technologies Pvt. Ltd.',
  platform_gstin VARCHAR(20),
  platform_state VARCHAR(80) NOT NULL DEFAULT 'Bihar',
  support_email VARCHAR(150) NOT NULL DEFAULT 'support@schoolhub.example',
  email_from_name VARCHAR(120) NOT NULL DEFAULT 'SchoolHub Platform',
  email_from_address VARCHAR(150) NOT NULL DEFAULT 'noreply@schoolhub.example',
  otp_expiry_minutes INT NOT NULL DEFAULT 10 CHECK (otp_expiry_minutes BETWEEN 2 AND 60),
  password_min_length INT NOT NULL DEFAULT 8 CHECK (password_min_length BETWEEN 8 AND 32),
  session_access_ttl_minutes INT NOT NULL DEFAULT 15 CHECK (session_access_ttl_minutes BETWEEN 5 AND 120),
  session_refresh_ttl_days INT NOT NULL DEFAULT 7 CHECK (session_refresh_ttl_days BETWEEN 1 AND 90),
  audit_retention_days INT NOT NULL DEFAULT 365 CHECK (audit_retention_days BETWEEN 30 AND 3650),
  error_retention_days INT NOT NULL DEFAULT 90 CHECK (error_retention_days BETWEEN 7 AND 365),
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT,
  release_flags JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
