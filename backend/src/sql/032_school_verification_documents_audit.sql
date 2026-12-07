-- Phase 2: School onboarding applications, legal verification checks, private documents, and platform audit logs
-- Depends on 030_platform_layer_and_licenses.sql and 031_superadmin_billing_tickets_managers.sql

ALTER TABLE schools
  ADD COLUMN IF NOT EXISTS udise_code VARCHAR(32),
  ADD COLUMN IF NOT EXISTS affiliation_number VARCHAR(64),
  ADD COLUMN IF NOT EXISTS address_line TEXT,
  ADD COLUMN IF NOT EXISTS city VARCHAR(80),
  ADD COLUMN IF NOT EXISTS state VARCHAR(80),
  ADD COLUMN IF NOT EXISTS pin_code VARCHAR(16),
  ADD COLUMN IF NOT EXISTS registration_type VARCHAR(20)
    CHECK (registration_type IS NULL OR registration_type IN ('trust', 'society', 'company', 'other')),
  ADD COLUMN IF NOT EXISTS registration_name VARCHAR(180),
  ADD COLUMN IF NOT EXISTS registration_number VARCHAR(80),
  ADD COLUMN IF NOT EXISTS pan_number VARCHAR(20),
  ADD COLUMN IF NOT EXISTS gstin VARCHAR(20),
  ADD COLUMN IF NOT EXISTS website_url VARCHAR(255),
  ADD COLUMN IF NOT EXISTS estimated_students INT
    CHECK (estimated_students IS NULL OR estimated_students >= 0),
  ADD COLUMN IF NOT EXISTS estimated_teachers INT
    CHECK (estimated_teachers IS NULL OR estimated_teachers >= 0),
  ADD COLUMN IF NOT EXISTS secondary_contact_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS secondary_contact_email VARCHAR(150),
  ADD COLUMN IF NOT EXISTS secondary_contact_phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS authorized_person_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS authorized_person_designation VARCHAR(80),
  ADD COLUMN IF NOT EXISTS authorized_person_phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS authorized_person_email VARCHAR(150),
  ADD COLUMN IF NOT EXISTS billing_contact_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS billing_contact_email VARCHAR(150),
  ADD COLUMN IF NOT EXISTS billing_contact_phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS verification_status VARCHAR(24) NOT NULL DEFAULT 'lead'
    CHECK (verification_status IN ('lead', 'verifying', 'verified', 'agreement_signed', 'active', 'rejected', 'suspended')),
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS verified_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE schools
SET verification_status = 'active',
    verified_at = COALESCE(verified_at, created_at)
WHERE verification_status = 'lead';

CREATE INDEX IF NOT EXISTS idx_schools_verification_status
  ON schools (verification_status, created_at DESC);

ALTER TABLE school_inquiries
  ADD COLUMN IF NOT EXISTS school_code VARCHAR(32),
  ADD COLUMN IF NOT EXISTS udise_code VARCHAR(32),
  ADD COLUMN IF NOT EXISTS affiliation_number VARCHAR(64),
  ADD COLUMN IF NOT EXISTS address_line TEXT,
  ADD COLUMN IF NOT EXISTS pin_code VARCHAR(16),
  ADD COLUMN IF NOT EXISTS registration_type VARCHAR(20)
    CHECK (registration_type IS NULL OR registration_type IN ('trust', 'society', 'company', 'other')),
  ADD COLUMN IF NOT EXISTS registration_name VARCHAR(180),
  ADD COLUMN IF NOT EXISTS registration_number VARCHAR(80),
  ADD COLUMN IF NOT EXISTS pan_number VARCHAR(20),
  ADD COLUMN IF NOT EXISTS gstin VARCHAR(20),
  ADD COLUMN IF NOT EXISTS website_url VARCHAR(255),
  ADD COLUMN IF NOT EXISTS estimated_teachers INT
    CHECK (estimated_teachers IS NULL OR estimated_teachers >= 0),
  ADD COLUMN IF NOT EXISTS secondary_contact_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS secondary_contact_email VARCHAR(150),
  ADD COLUMN IF NOT EXISTS secondary_contact_phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS authorized_person_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS authorized_person_designation VARCHAR(80),
  ADD COLUMN IF NOT EXISTS authorized_person_phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS authorized_person_email VARCHAR(150),
  ADD COLUMN IF NOT EXISTS billing_contact_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS billing_contact_email VARCHAR(150),
  ADD COLUMN IF NOT EXISTS billing_contact_phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS verification_status VARCHAR(24) NOT NULL DEFAULT 'lead'
    CHECK (verification_status IN ('lead', 'verifying', 'verified', 'agreement_signed', 'active', 'rejected', 'suspended')),
  ADD COLUMN IF NOT EXISTS document_status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (document_status IN ('pending', 'incomplete', 'submitted', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS assigned_reviewer_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS verified_by INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS agreement_signed_at TIMESTAMPTZ;

UPDATE school_inquiries
SET verification_status = CASE
  WHEN status = 'provisioned' THEN 'active'
  WHEN status = 'rejected' THEN 'rejected'
  WHEN status = 'contacted' THEN 'verifying'
  ELSE 'lead'
END
WHERE verification_status = 'lead'
  AND status IN ('provisioned', 'rejected', 'contacted');

CREATE INDEX IF NOT EXISTS idx_school_inquiries_verification_status
  ON school_inquiries (verification_status, updated_at DESC);

CREATE TABLE IF NOT EXISTS school_verification_checks (
  id BIGSERIAL PRIMARY KEY,
  inquiry_id BIGINT REFERENCES school_inquiries(id) ON DELETE CASCADE,
  school_id INT REFERENCES schools(id) ON DELETE CASCADE,
  check_type VARCHAR(40) NOT NULL
    CHECK (check_type IN (
      'udise',
      'board_affiliation',
      'phone_callback',
      'email_verification',
      'authorization_letter',
      'agreement'
    )),
  status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_review', 'verified', 'failed', 'not_applicable')),
  reviewer_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (inquiry_id IS NOT NULL OR school_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_svc_inquiry_check
  ON school_verification_checks (inquiry_id, check_type)
  WHERE inquiry_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_svc_school_check
  ON school_verification_checks (school_id, check_type)
  WHERE school_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS school_documents (
  id BIGSERIAL PRIMARY KEY,
  inquiry_id BIGINT REFERENCES school_inquiries(id) ON DELETE CASCADE,
  school_id INT REFERENCES schools(id) ON DELETE CASCADE,
  document_type VARCHAR(40) NOT NULL
    CHECK (document_type IN (
      'registration_cert',
      'affiliation_cert',
      'authorization_letter',
      'agreement'
    )),
  storage_provider VARCHAR(30) NOT NULL DEFAULT 'local_private'
    CHECK (storage_provider IN ('cloudinary_private', 'local_private')),
  storage_key TEXT NOT NULL,
  resource_type VARCHAR(20) NOT NULL DEFAULT 'raw',
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  review_status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'approved', 'rejected')),
  review_notes TEXT,
  uploaded_by_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  reviewed_by_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (inquiry_id IS NOT NULL OR school_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_school_documents_inquiry
  ON school_documents (inquiry_id, document_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_school_documents_school
  ON school_documents (school_id, document_type, created_at DESC);

CREATE TABLE IF NOT EXISTS school_application_history (
  id BIGSERIAL PRIMARY KEY,
  inquiry_id BIGINT NOT NULL REFERENCES school_inquiries(id) ON DELETE CASCADE,
  from_status VARCHAR(24),
  to_status VARCHAR(24) NOT NULL,
  changed_by_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  reason TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_application_history_inquiry
  ON school_application_history (inquiry_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_platform_admin_id INT REFERENCES platform_admins(id) ON DELETE SET NULL,
  school_id INT REFERENCES schools(id) ON DELETE SET NULL,
  inquiry_id BIGINT REFERENCES school_inquiries(id) ON DELETE SET NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id BIGINT NOT NULL,
  action VARCHAR(80) NOT NULL,
  reason TEXT,
  before_state JSONB,
  after_state JSONB,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_school
  ON platform_audit_logs (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_inquiry
  ON platform_audit_logs (inquiry_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_actor
  ON platform_audit_logs (actor_platform_admin_id, created_at DESC);
