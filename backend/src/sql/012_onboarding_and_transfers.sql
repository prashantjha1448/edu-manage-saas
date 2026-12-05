-- Feature 5: Approval-first onboarding workflow (pending -> verified -> approved / rejected)
CREATE TABLE onboarding_applications (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  applicant_type VARCHAR(20) NOT NULL
    CHECK (applicant_type IN ('student', 'teacher', 'staff')),
  applicant_name VARCHAR(100) NOT NULL,
  contact_phone VARCHAR(20),
  contact_email VARCHAR(150),
  payload JSONB NOT NULL,
  otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  docs_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'approved', 'rejected')),
  rejection_reason TEXT,
  reviewed_by INT REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_user_id INT REFERENCES users(id),
  created_profile_id INT,
  generated_code VARCHAR(30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (contact_phone IS NOT NULL OR contact_email IS NOT NULL)
);

CREATE INDEX idx_onboarding_school_status
  ON onboarding_applications (school_id, status, applicant_type);

-- Feature 4: Secure cross-school student transfer with explicit OTP consent
CREATE TABLE student_transfers (
  id SERIAL PRIMARY KEY,
  source_school_id INT NOT NULL REFERENCES schools(id),
  source_student_id INT NOT NULL REFERENCES students(id),
  target_school_id INT NOT NULL REFERENCES schools(id),
  initiated_by INT NOT NULL REFERENCES users(id),
  consented_by_user_id INT REFERENCES users(id),
  otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  consent_granted_at TIMESTAMPTZ,
  shared_snapshot JSONB,
  target_application_id INT REFERENCES onboarding_applications(id),
  target_student_id INT REFERENCES students(id),
  status VARCHAR(20) NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'consented', 'imported', 'completed', 'rejected', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_school_id <> target_school_id)
);

CREATE INDEX idx_transfers_target_school
  ON student_transfers (target_school_id, status);

CREATE INDEX idx_transfers_source_student
  ON student_transfers (source_student_id);

-- Shared OTP verification store (until Redis is added in later phases)
CREATE TABLE otp_verifications (
  id SERIAL PRIMARY KEY,
  identifier VARCHAR(150) NOT NULL,
  purpose VARCHAR(30) NOT NULL
    CHECK (purpose IN ('login', 'onboarding', 'student_phone_verify', 'transfer_consent', 'password_reset')),
  otp_hash TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_otp_lookup
  ON otp_verifications (identifier, purpose, created_at DESC);
