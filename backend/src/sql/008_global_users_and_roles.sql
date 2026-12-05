-- Upgrade users to a global identity table (multi-school, multi-role)
ALTER TABLE users
  DROP COLUMN school_id,
  DROP COLUMN role,
  DROP CONSTRAINT IF EXISTS users_email_key,
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD COLUMN phone VARCHAR(20),
  ADD CONSTRAINT users_contact_required CHECK (email IS NOT NULL OR phone IS NOT NULL);

-- Case-insensitive unique email & unique phone (only when non-null)
CREATE UNIQUE INDEX users_email_lower_unique
  ON users (LOWER(email))
  WHERE email IS NOT NULL;

CREATE UNIQUE INDEX users_phone_unique
  ON users (phone)
  WHERE phone IS NOT NULL;

-- School-scoped roles per global user (supports multiple schools & multiple roles per school)
CREATE TABLE user_school_roles (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  school_id INT NOT NULL REFERENCES schools(id),
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'teacher', 'student', 'parent', 'guard', 'driver')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, school_id, role)
);

CREATE INDEX idx_user_school_roles_school_role
  ON user_school_roles (school_id, role)
  WHERE is_active = TRUE;
