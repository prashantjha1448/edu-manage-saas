-- School Admin ERP Complete Extensions (Phases 0-12)
-- Reuses and extends existing 001..036 PostgreSQL schema safely and idempotently.

-- Phase 0 & 12: Role-Permission Matrix per School
CREATE TABLE IF NOT EXISTS school_role_permissions (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  role VARCHAR(30) NOT NULL
    CHECK (role IN ('admin', 'teacher', 'student', 'parent', 'guard', 'driver', 'clerk', 'accountant', 'librarian')),
  permission_key VARCHAR(80) NOT NULL,
  is_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by INT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, role, permission_key)
);

CREATE INDEX IF NOT EXISTS idx_school_role_perms_lookup
  ON school_role_permissions (school_id, role);

-- Phase 1 & 12: School Settings, Academic Year Status, Class Teacher, Grading Scales
ALTER TABLE academic_years
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active';

UPDATE academic_years
SET status = CASE WHEN is_current THEN 'active' ELSE status END
WHERE status IS NULL OR status = '';

ALTER TABLE sections
  ADD COLUMN IF NOT EXISTS class_teacher_id INT REFERENCES teachers(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS grading_scales (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS grading_scale_bands (
  id SERIAL PRIMARY KEY,
  scale_id INT NOT NULL REFERENCES grading_scales(id) ON DELETE CASCADE,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  min_percentage NUMERIC(5,2) NOT NULL CHECK (min_percentage >= 0 AND min_percentage <= 100),
  max_percentage NUMERIC(5,2) NOT NULL CHECK (max_percentage >= 0 AND max_percentage <= 100),
  grade_label VARCHAR(16) NOT NULL,
  grade_point NUMERIC(4,2),
  remarks VARCHAR(80),
  CHECK (max_percentage >= min_percentage)
);

CREATE TABLE IF NOT EXISTS school_settings (
  school_id INT PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  working_days SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5,6}'::smallint[],
  timezone VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
  currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  admission_prefix VARCHAR(20) NOT NULL DEFAULT 'ADM',
  receipt_prefix VARCHAR(20) NOT NULL DEFAULT 'RCPT',
  tc_prefix VARCHAR(20) NOT NULL DEFAULT 'TC',
  low_attendance_threshold NUMERIC(5,2) NOT NULL DEFAULT 75.00
    CHECK (low_attendance_threshold BETWEEN 1 AND 100),
  default_grading_scale_id INT REFERENCES grading_scales(id) ON DELETE SET NULL,
  updated_by INT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Phase 2: Password reset flag on credential generation
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

-- Phase 3: Enquiries & Transfer Certificates (TC / Alumni)
CREATE TABLE IF NOT EXISTS admission_enquiries (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id INT REFERENCES academic_years(id) ON DELETE SET NULL,
  desired_class_id INT REFERENCES classes(id) ON DELETE SET NULL,
  student_name VARCHAR(120) NOT NULL,
  parent_name VARCHAR(120) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  email VARCHAR(150),
  source VARCHAR(40) NOT NULL DEFAULT 'walk_in',
  status VARCHAR(25) NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'visited', 'converted', 'lost')),
  notes TEXT,
  converted_application_id INT REFERENCES onboarding_applications(id) ON DELETE SET NULL,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enquiries_school_status
  ON admission_enquiries (school_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS student_transfer_certificates (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  tc_number VARCHAR(50) NOT NULL,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT NOT NULL,
  conduct VARCHAR(60) NOT NULL DEFAULT 'Good',
  last_class_id INT REFERENCES classes(id) ON DELETE SET NULL,
  remarks TEXT,
  is_alumni BOOLEAN NOT NULL DEFAULT FALSE,
  issued_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, tc_number)
);

-- Phase 5: Timetable Period Timings, Rooms & Substitute Teachers
ALTER TABLE timetables
  ADD COLUMN IF NOT EXISTS room_number VARCHAR(30);

CREATE TABLE IF NOT EXISTS timetable_periods (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  period_number SMALLINT NOT NULL CHECK (period_number BETWEEN 1 AND 12),
  label VARCHAR(50) NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_break BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (school_id, period_number),
  CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS timetable_substitutes (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  timetable_id INT NOT NULL REFERENCES timetables(id) ON DELETE CASCADE,
  substitute_date DATE NOT NULL,
  original_teacher_id INT NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  substitute_teacher_id INT NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  reason TEXT,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (timetable_id, substitute_date),
  CHECK (original_teacher_id <> substitute_teacher_id)
);

-- Phase 6: Exam Lock/Unlock & Exam Schedules
ALTER TABLE exams
  ADD COLUMN IF NOT EXISTS marks_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS locked_by INT REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS exam_schedules (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  exam_id INT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  class_id INT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  exam_date DATE NOT NULL,
  start_time TIME,
  end_time TIME,
  max_marks NUMERIC(6,2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  passing_marks NUMERIC(6,2) NOT NULL DEFAULT 33 CHECK (passing_marks >= 0),
  room_number VARCHAR(30),
  UNIQUE (exam_id, class_id, subject_id)
);

-- Phase 7: Fee Heads, Payment Refunds/Refs & School Expenses
CREATE TABLE IF NOT EXISTS fee_heads (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  code VARCHAR(30) NOT NULL,
  description VARCHAR(255),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS reference_no VARCHAR(100),
  ADD COLUMN IF NOT EXISTS refunded_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (refunded_amount_paise >= 0),
  ADD COLUMN IF NOT EXISTS refund_reason TEXT,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_by INT REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS school_expenses (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  category VARCHAR(50) NOT NULL,
  title VARCHAR(150) NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_mode VARCHAR(30) NOT NULL DEFAULT 'bank_transfer'
    CHECK (payment_mode IN ('cash', 'upi', 'bank_transfer', 'cheque', 'card')),
  vendor_name VARCHAR(120),
  reference_no VARCHAR(100),
  notes TEXT,
  recorded_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_expenses_date
  ON school_expenses (school_id, expense_date DESC);

-- Phase 8: Communication Notices, Templates & Read Status
CREATE TABLE IF NOT EXISTS notification_templates (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  channel VARCHAR(20) NOT NULL DEFAULT 'in_app'
    CHECK (channel IN ('in_app', 'email', 'sms', 'push')),
  subject VARCHAR(180),
  body TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);

CREATE TABLE IF NOT EXISTS school_notices (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL,
  body TEXT NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'notice'
    CHECK (category IN ('notice', 'circular', 'event', 'urgent', 'holiday')),
  target_scope VARCHAR(20) NOT NULL DEFAULT 'all'
    CHECK (target_scope IN ('all', 'roles', 'classes', 'individual')),
  target_roles TEXT[] NOT NULL DEFAULT '{}'::text[],
  target_class_ids INT[] NOT NULL DEFAULT '{}'::int[],
  target_user_ids INT[] NOT NULL DEFAULT '{}'::int[],
  channels TEXT[] NOT NULL DEFAULT '{in_app}'::text[],
  template_id INT REFERENCES notification_templates(id) ON DELETE SET NULL,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_notice_reads (
  notice_id BIGINT NOT NULL REFERENCES school_notices(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (notice_id, user_id)
);

-- Phase 9: Transport Extensions
ALTER TABLE bus_routes
  ADD COLUMN IF NOT EXISTS guard_staff_id INT REFERENCES staff(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS route_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (route_fee_paise >= 0);

-- Phase 10: Extras — Library, Inventory & Admin Visitor Gate Pass support
CREATE TABLE IF NOT EXISTS library_books (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  isbn VARCHAR(40),
  title VARCHAR(180) NOT NULL,
  author VARCHAR(120) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'General',
  shelf_code VARCHAR(30),
  total_copies INT NOT NULL DEFAULT 1 CHECK (total_copies >= 1),
  available_copies INT NOT NULL DEFAULT 1 CHECK (available_copies >= 0 AND available_copies <= total_copies),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS library_issues (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  book_id BIGINT NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
  borrower_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  borrower_name VARCHAR(120) NOT NULL,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  return_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'returned', 'overdue', 'lost')),
  fine_paise BIGINT NOT NULL DEFAULT 0 CHECK (fine_paise >= 0),
  issued_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  sku VARCHAR(50) NOT NULL,
  name VARCHAR(140) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'General',
  unit VARCHAR(25) NOT NULL DEFAULT 'pcs',
  quantity INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reorder_level INT NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  unit_cost_paise BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost_paise >= 0),
  location VARCHAR(80),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, sku)
);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  item_id BIGINT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  tx_type VARCHAR(20) NOT NULL CHECK (tx_type IN ('in', 'out', 'adjustment')),
  quantity_delta INT NOT NULL,
  remarks TEXT,
  actor_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE gate_logs
  ALTER COLUMN guard_staff_id DROP NOT NULL;

-- Phase 11: Website CMS Banners, Contacts, Publish Toggle & Text Pages
ALTER TABLE school_sites
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS banners JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS contact_email VARCHAR(150),
  ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(25),
  ADD COLUMN IF NOT EXISTS footer_text TEXT;

CREATE TABLE IF NOT EXISTS school_cms_pages (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  slug VARCHAR(80) NOT NULL,
  title VARCHAR(160) NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  updated_by INT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, slug)
);

-- Register optional Phase 10 modules cleanly in central module registry (enabled on paid plans)
INSERT INTO modules (code, name, description, category, availability_status, depends_on)
VALUES
  ('library', 'Library Management', 'Book catalog, issue/return tracking, and overdue fines.', 'operations', 'ga', NULL),
  ('inventory', 'Campus Inventory', 'Asset, stationery, lab and uniform stock management.', 'operations', 'ga', NULL)
ON CONFLICT (code) DO NOTHING;

INSERT INTO plan_modules (plan_id, module_code, is_enabled)
SELECT p.id, m.code, TRUE
FROM plans p
CROSS JOIN modules m
WHERE m.code IN ('library', 'inventory')
ON CONFLICT (plan_id, module_code) DO NOTHING;
