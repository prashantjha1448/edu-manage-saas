-- Pan-India school onboarding inquiries & platform super-admin provisioning
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE school_sites
  ADD COLUMN IF NOT EXISTS state VARCHAR(80) NOT NULL DEFAULT 'Bihar';

CREATE TABLE IF NOT EXISTS school_inquiries (
  id BIGSERIAL PRIMARY KEY,
  reference_code VARCHAR(32) NOT NULL UNIQUE,
  school_name VARCHAR(150) NOT NULL,
  board VARCHAR(60) NOT NULL DEFAULT 'CBSE',
  city VARCHAR(80) NOT NULL,
  state VARCHAR(80) NOT NULL,
  student_count_estimate INT CHECK (student_count_estimate IS NULL OR student_count_estimate > 0),
  contact_name VARCHAR(120) NOT NULL,
  contact_designation VARCHAR(80) NOT NULL DEFAULT 'Principal / Director',
  contact_email VARCHAR(150) NOT NULL,
  contact_phone VARCHAR(20) NOT NULL,
  preferred_slug VARCHAR(80),
  preferred_domain VARCHAR(150),
  message TEXT,
  status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'contacted', 'provisioned', 'rejected')),
  review_notes TEXT,
  reviewed_by INT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  provisioned_school_id INT REFERENCES schools(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_inquiries_status
  ON school_inquiries (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_school_inquiries_state
  ON school_inquiries (state, city);
