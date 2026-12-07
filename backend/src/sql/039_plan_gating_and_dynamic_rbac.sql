-- Phase 1: Plan/Feature Gating + Dynamic DB-Driven Roles, Departments & Scoped Permissions
-- Reuses and extends existing plans, modules, plan_modules, school_licenses, school_module_overrides, and user_school_roles.

-- 1. Optional add-on pricing metadata on modules for future Super Admin plan builder UI
ALTER TABLE modules
  ADD COLUMN IF NOT EXISTS addon_price_paise BIGINT NOT NULL DEFAULT 0 CHECK (addon_price_paise >= 0),
  ADD COLUMN IF NOT EXISTS is_core_plan_module BOOLEAN NOT NULL DEFAULT FALSE;

-- Register additional SaaS modules cleanly
INSERT INTO modules (code, name, description, category, availability_status, depends_on, addon_price_paise, is_core_plan_module)
VALUES
  ('admissions', 'Admissions & Certificates', 'Enquiries, applications, document checklist, admission approval, and school certificates.', 'core', 'ga', NULL, 0, TRUE),
  ('custom_roles', 'Custom Roles & Department RBAC', 'Unlimited DB-driven custom roles, departments, and scoped permissions.', 'enterprise', 'ga', NULL, 99900, FALSE),
  ('departments', 'Department Workspaces', 'Isolated operational workspaces for Reception, Library, Accounts, Transport, Sports, and Labs.', 'operations', 'ga', NULL, 149900, FALSE),
  ('labs', 'Science & Computer Labs', 'Physics, Chemistry, Biology, Computer, and General Lab inventory & usage.', 'academic', 'ga', 'academics', 79900, FALSE),
  ('sports', 'Sports Department', 'Sports inventory, equipment issue/return, events, and participation.', 'operations', 'ga', NULL, 49900, FALSE),
  ('bookstore', 'Bookstore & Stationery', 'Class-wise books, stock purchases, student sales, and stock alerts.', 'operations', 'ga', NULL, 49900, FALSE),
  ('reception', 'Reception & Visitor Desk', 'Visitor logs, parent enquiries, appointments, and complaint routing.', 'operations', 'ga', NULL, 49900, FALSE),
  ('hostel', 'Hostel & Boarding', 'Rooms, allocations, and boarding fee integration.', 'operations', 'beta', NULL, 99900, FALSE)
ON CONFLICT (code) DO NOTHING;

-- Starter (small school): core modules enabled for single School Admin; custom_roles/departments disabled
INSERT INTO plan_modules (plan_id, module_code, is_enabled)
SELECT p.id, m.code,
  CASE
    WHEN p.code = 'starter' THEN m.code IN ('admissions')
    WHEN p.code = 'growth' THEN m.code IN ('admissions', 'custom_roles', 'departments', 'sports', 'bookstore', 'reception', 'salary_slips', 'analytics')
    WHEN p.code = 'enterprise' THEN TRUE
    ELSE FALSE
  END
FROM plans p
JOIN modules m ON m.code IN ('admissions', 'custom_roles', 'departments', 'labs', 'sports', 'bookstore', 'reception', 'hostel', 'salary_slips', 'analytics')
ON CONFLICT (plan_id, module_code) DO NOTHING;

-- Keep starter explicit disables clear without overwriting any manual overrides
INSERT INTO plan_modules (plan_id, module_code, is_enabled)
SELECT p.id, m.code, FALSE
FROM plans p
JOIN modules m ON m.code IN ('custom_roles', 'departments', 'labs', 'sports', 'bookstore', 'reception', 'hostel', 'salary_slips')
WHERE p.code = 'starter'
ON CONFLICT (plan_id, module_code) DO NOTHING;

-- 2. Extend user_school_roles allowed portal/system roles cleanly (adds principal/clerk/accountant/librarian alongside existing 6)
ALTER TABLE user_school_roles
  DROP CONSTRAINT IF EXISTS user_school_roles_role_check;

ALTER TABLE user_school_roles
  ADD CONSTRAINT user_school_roles_role_check
  CHECK (role IN ('admin', 'principal', 'teacher', 'student', 'parent', 'guard', 'driver', 'clerk', 'accountant', 'librarian'));

-- 3. Dynamic School Departments (tenant-scoped)
CREATE TABLE IF NOT EXISTS school_departments (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  updated_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);

CREATE INDEX IF NOT EXISTS idx_school_departments_school_active
  ON school_departments (school_id, is_active, name);

-- 4. Unlimited Custom DB-Driven School Roles (tenant-scoped)
CREATE TABLE IF NOT EXISTS school_roles (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  code VARCHAR(60) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255),
  department_id INT REFERENCES school_departments(id) ON DELETE SET NULL,
  base_role VARCHAR(30),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  updated_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);

CREATE UNIQUE INDEX IF NOT EXISTS school_roles_school_lower_name_uidx
  ON school_roles (school_id, LOWER(name));

CREATE INDEX IF NOT EXISTS idx_school_roles_school_active
  ON school_roles (school_id, is_active, id);

-- 5. Granular Scoped Role Permissions (view/create/edit/delete/approve/export/manage + own/assigned_class/department/school)
CREATE TABLE IF NOT EXISTS school_role_granular_permissions (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  role_id BIGINT NOT NULL REFERENCES school_roles(id) ON DELETE CASCADE,
  permission_key VARCHAR(100) NOT NULL,
  scope VARCHAR(20) NOT NULL DEFAULT 'school'
    CHECK (scope IN ('own', 'assigned_class', 'department', 'school')),
  is_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by INT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, role_id, permission_key)
);

CREATE INDEX IF NOT EXISTS idx_role_granular_perms_lookup
  ON school_role_granular_permissions (school_id, role_id);

-- 6. User -> Custom Role & Department Assignments (supports multi-role + Principal admin verification)
CREATE TABLE IF NOT EXISTS user_school_role_assignments (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id BIGINT NOT NULL REFERENCES school_roles(id) ON DELETE CASCADE,
  department_id INT REFERENCES school_departments(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  principal_verified BOOLEAN NOT NULL DEFAULT TRUE,
  verified_by INT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  assigned_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_role_assignments_lookup
  ON user_school_role_assignments (school_id, user_id, is_active);

-- 7. Seed default system departments & core system roles idempotently for existing schools
INSERT INTO school_departments (school_id, code, name, description, is_system)
SELECT s.id, d.code, d.name, d.description, TRUE
FROM schools s
CROSS JOIN (
  VALUES
    ('administration', 'Administration', 'Principal and School Administration'),
    ('academics', 'Academics & Examinations', 'Teaching faculty, timetable, and exam coordination'),
    ('admission', 'Admission & Reception', 'Enquiries, applications, and front desk'),
    ('accounts', 'Accounts & Finance', 'Fees, expenses, and payroll'),
    ('library', 'Library', 'Book catalog, circulation, and fines'),
    ('bookstore', 'Bookstore & Stationery', 'Book sales and uniform inventory'),
    ('transport', 'Transport & Fleet', 'Routes, buses, drivers, and fuel'),
    ('sports', 'Sports & Athletics', 'Equipment and athletic events'),
    ('labs', 'Laboratories', 'Physics, Chemistry, Biology, and Computer labs')
) AS d(code, name, description)
ON CONFLICT (school_id, code) DO NOTHING;

INSERT INTO school_roles (school_id, code, name, description, base_role, is_system)
SELECT s.id, r.code, r.name, r.description, r.base_role, TRUE
FROM schools s
CROSS JOIN (
  VALUES
    ('admin', 'School Admin', 'Full access to all features enabled by the school plan.', 'admin'),
    ('principal', 'Principal', 'Academic head with salary, leave, admission, and admin verification authority.', 'principal'),
    ('teacher', 'Teacher', 'Class attendance, homework, and marks entry for assigned classes.', 'teacher'),
    ('clerk', 'Office Clerk', 'Admissions intake and campus office support.', 'clerk'),
    ('accountant', 'Accountant', 'Fee collection, expenses, and financial reporting.', 'accountant'),
    ('librarian', 'Librarian', 'Library catalog, book issue/return, and fines.', 'librarian')
) AS r(code, name, description, base_role)
ON CONFLICT (school_id, code) DO NOTHING;
