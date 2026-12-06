-- Super Admin console expansion: account handlers, purchase/payment history, and school support tickets

ALTER TABLE schools
  ADD COLUMN IF NOT EXISTS account_manager_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS account_manager_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS account_manager_email VARCHAR(150),
  ADD COLUMN IF NOT EXISTS account_manager_phone VARCHAR(30);

ALTER TABLE school_licenses
  ADD COLUMN IF NOT EXISTS next_due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_due_amount_paise BIGINT CHECK (next_due_amount_paise IS NULL OR next_due_amount_paise >= 0),
  ADD COLUMN IF NOT EXISTS preferred_payment_mode VARCHAR(20)
    CHECK (preferred_payment_mode IS NULL OR preferred_payment_mode IN ('upi', 'card', 'cash', 'bank_transfer'));

CREATE TABLE IF NOT EXISTS school_billing_history (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  license_id BIGINT REFERENCES school_licenses(id) ON DELETE SET NULL,
  plan_id INT REFERENCES plans(id) ON DELETE SET NULL,
  invoice_number VARCHAR(64) NOT NULL UNIQUE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  payment_mode VARCHAR(20) NOT NULL
    CHECK (payment_mode IN ('upi', 'card', 'cash', 'bank_transfer')),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'paid'
    CHECK (payment_status IN ('paid', 'pending', 'failed', 'refunded')),
  payment_reference VARCHAR(120),
  billing_period_start TIMESTAMPTZ,
  billing_period_end TIMESTAMPTZ,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_due_at TIMESTAMPTZ,
  notes TEXT,
  recorded_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    billing_period_start IS NULL
    OR billing_period_end IS NULL
    OR billing_period_end >= billing_period_start
  )
);

CREATE INDEX IF NOT EXISTS idx_school_billing_history_school_paid
  ON school_billing_history (school_id, paid_at DESC);

CREATE TABLE IF NOT EXISTS support_tickets (
  id BIGSERIAL PRIMARY KEY,
  ticket_code VARCHAR(32) NOT NULL UNIQUE,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  raised_by_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  raised_by_name VARCHAR(120) NOT NULL,
  raised_by_contact VARCHAR(150),
  category VARCHAR(30) NOT NULL DEFAULT 'bug'
    CHECK (category IN ('bug', 'billing', 'feature', 'access', 'other')),
  priority VARCHAR(20) NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status VARCHAR(20) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  subject VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  assigned_to_platform_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_priority
  ON support_tickets (status, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_school
  ON support_tickets (school_id, created_at DESC);
