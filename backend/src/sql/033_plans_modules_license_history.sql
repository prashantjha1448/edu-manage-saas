-- Phase 3: Configurable plans, central module registry, five-layer overrides, license history, and renewal reminders
-- Depends on 030_platform_layer_and_licenses.sql, 031_superadmin_billing_tickets_managers.sql, and 032_school_verification_documents_audit.sql

ALTER TABLE plans
  ADD COLUMN IF NOT EXISTS price_paise BIGINT NOT NULL DEFAULT 0 CHECK (price_paise >= 0),
  ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(20) NOT NULL DEFAULT 'annual'
    CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual', 'custom')),
  ADD COLUMN IF NOT EXISTS max_teachers INT NOT NULL DEFAULT 50 CHECK (max_teachers > 0),
  ADD COLUMN IF NOT EXISTS max_admins INT NOT NULL DEFAULT 3 CHECK (max_admins > 0),
  ADD COLUMN IF NOT EXISTS extra_limits JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE plans
SET price_paise = 1999900,
    billing_cycle = 'annual',
    max_teachers = 40,
    max_admins = 3
WHERE code = 'starter' AND price_paise = 0;

UPDATE plans
SET price_paise = 4999900,
    billing_cycle = 'annual',
    max_teachers = 150,
    max_admins = 8
WHERE code = 'growth' AND price_paise = 0;

UPDATE plans
SET price_paise = 14999900,
    billing_cycle = 'annual',
    max_teachers = 1000,
    max_admins = 25
WHERE code = 'enterprise' AND price_paise = 0;

ALTER TABLE school_licenses
  ADD COLUMN IF NOT EXISTS max_teachers INT NOT NULL DEFAULT 50 CHECK (max_teachers > 0),
  ADD COLUMN IF NOT EXISTS max_admins INT NOT NULL DEFAULT 3 CHECK (max_admins > 0),
  ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(20) NOT NULL DEFAULT 'annual'
    CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual', 'custom')),
  ADD COLUMN IF NOT EXISTS price_paise BIGINT NOT NULL DEFAULT 0 CHECK (price_paise >= 0),
  ADD COLUMN IF NOT EXISTS custom_price_paise BIGINT CHECK (custom_price_paise IS NULL OR custom_price_paise >= 0),
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'paid'
    CHECK (payment_status IN ('paid', 'pending', 'overdue', 'refunded')),
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;

ALTER TABLE school_licenses
  DROP CONSTRAINT IF EXISTS school_licenses_status_check;

ALTER TABLE school_licenses
  ADD CONSTRAINT school_licenses_status_check
  CHECK (status IN ('pending', 'active', 'grace', 'limited', 'suspended', 'expired', 'locked'));

UPDATE school_licenses sl
SET max_teachers = p.max_teachers,
    max_admins = p.max_admins,
    billing_cycle = p.billing_cycle,
    price_paise = p.price_paise
FROM plans p
WHERE sl.plan_id = p.id
  AND sl.price_paise = 0;

CREATE TABLE IF NOT EXISTS modules (
  id SERIAL PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  category VARCHAR(40) NOT NULL DEFAULT 'core'
    CHECK (category IN ('core', 'academic', 'finance', 'operations', 'analytics', 'enterprise')),
  availability_status VARCHAR(20) NOT NULL DEFAULT 'ga'
    CHECK (availability_status IN ('ga', 'beta', 'scheduled', 'deprecated', 'disabled')),
  release_at TIMESTAMPTZ,
  depends_on VARCHAR(50),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO modules (code, name, description, category, availability_status, depends_on)
VALUES
  ('attendance', 'Attendance & Roll Call', 'Student and employee attendance tracking and reporting.', 'core', 'ga', NULL),
  ('academics', 'Academics & Examinations', 'Classes, subjects, timetables, exams, marksheets, and grading.', 'academic', 'ga', NULL),
  ('fees', 'Fees & Collections', 'Fee structures, challans, receipts, and payment tracking.', 'finance', 'ga', NULL),
  ('transport', 'Transport & Fleet', 'Bus routes, stops, vehicle assignments, and live trips.', 'operations', 'ga', NULL),
  ('notifications', 'Parent & Staff Notifications', 'Circulars, alerts, and push announcements.', 'core', 'ga', NULL),
  ('custom_website', 'School Public Portal & Branding', 'White-label school showcase site and custom domain support.', 'enterprise', 'ga', NULL),
  ('analytics', 'Executive Analytics', 'Enrollment trends, fee recovery analytics, and cohort insights.', 'analytics', 'ga', 'academics'),
  ('priority_support', 'Priority SLA Support', 'Dedicated escalation queue and expedited response SLA.', 'enterprise', 'ga', NULL),
  ('homework', 'Homework & Submissions', 'Assignments, submission uploads, and teacher feedback.', 'academic', 'ga', 'academics'),
  ('projects', 'Student Projects', 'Project evaluations and milestone rubrics.', 'academic', 'ga', 'academics'),
  ('gate_logs', 'Campus Gate Security', 'Visitor and gate entry-exit logging for campus guards.', 'operations', 'beta', NULL),
  ('leaves', 'Staff & Student Leaves', 'Leave applications and approval workflows.', 'core', 'ga', 'attendance'),
  ('salary_slips', 'Payroll & Salary Slips', 'Staff salary slip generation and distribution.', 'finance', 'beta', NULL)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS plan_modules (
  plan_id INT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  module_code VARCHAR(50) NOT NULL REFERENCES modules(code) ON DELETE CASCADE,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (plan_id, module_code)
);

INSERT INTO plan_modules (plan_id, module_code, is_enabled)
SELECT p.id, m.code, COALESCE((p.features ->> m.code)::boolean, FALSE)
FROM plans p
JOIN modules m ON p.features ? m.code
ON CONFLICT (plan_id, module_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS school_module_overrides (
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  module_code VARCHAR(50) NOT NULL REFERENCES modules(code) ON DELETE CASCADE,
  is_enabled BOOLEAN NOT NULL,
  reason TEXT,
  updated_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (school_id, module_code)
);

CREATE TABLE IF NOT EXISTS license_history (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  license_id BIGINT REFERENCES school_licenses(id) ON DELETE SET NULL,
  action VARCHAR(40) NOT NULL
    CHECK (action IN (
      'created',
      'activated',
      'renewed',
      'extended',
      'upgraded',
      'downgraded',
      'limits_updated',
      'modules_updated',
      'suspended',
      'reactivated',
      'custom_pricing',
      'payment_status_updated',
      'status_changed'
    )),
  reason TEXT,
  previous_plan_id INT REFERENCES plans(id) ON DELETE SET NULL,
  new_plan_id INT REFERENCES plans(id) ON DELETE SET NULL,
  previous_snapshot JSONB,
  new_snapshot JSONB,
  changed_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_license_history_school_created
  ON license_history (school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS renewal_reminder_logs (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  license_id BIGINT NOT NULL REFERENCES school_licenses(id) ON DELETE CASCADE,
  reminder_window_days INT NOT NULL CHECK (reminder_window_days IN (30, 14, 7, 1)),
  license_ends_at TIMESTAMPTZ NOT NULL,
  recipient_email VARCHAR(150),
  status VARCHAR(20) NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'failed', 'acknowledged')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  UNIQUE (license_id, reminder_window_days, license_ends_at)
);

CREATE INDEX IF NOT EXISTS idx_renewal_reminders_school_sent
  ON renewal_reminder_logs (school_id, sent_at DESC);
