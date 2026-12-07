-- Phase 2: Configurable Scholar/Enrollment Numbering, Document Policies, 5-Step Admissions, Private Cloudinary Docs & Certificates
-- Depends on 007_students.sql, 011_enrollments_and_student_access.sql, 012_onboarding_and_transfers.sql, 037_admin_erp_core.sql

-- 1. Extend school_settings for per-school board, scholar/enrollment formats & counters
ALTER TABLE school_settings
  ADD COLUMN IF NOT EXISTS school_board VARCHAR(40) NOT NULL DEFAULT 'CBSE',
  ADD COLUMN IF NOT EXISTS scholar_prefix VARCHAR(20) NOT NULL DEFAULT 'ADM',
  ADD COLUMN IF NOT EXISTS scholar_separator VARCHAR(5) NOT NULL DEFAULT '-',
  ADD COLUMN IF NOT EXISTS scholar_include_year BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS scholar_padding SMALLINT NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS scholar_next_seq INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS enrollment_prefix VARCHAR(20) NOT NULL DEFAULT 'ENR',
  ADD COLUMN IF NOT EXISTS enrollment_next_seq INT NOT NULL DEFAULT 1;

INSERT INTO school_settings (school_id)
SELECT id FROM schools
ON CONFLICT (school_id) DO NOTHING;

UPDATE school_settings
SET scholar_prefix = COALESCE(NULLIF(TRIM(admission_prefix), ''), 'ADM')
WHERE scholar_prefix = 'ADM' AND NULLIF(TRIM(admission_prefix), '') IS NOT NULL;

-- 2. Extend teachers, staff, school_sites & students to store Cloudinary public_id cleanly
ALTER TABLE teachers
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS photo_public_id TEXT;

ALTER TABLE staff
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS photo_public_id TEXT;

ALTER TABLE school_sites
  ADD COLUMN IF NOT EXISTS logo_public_id TEXT,
  ADD COLUMN IF NOT EXISTS hero_image_public_id TEXT;

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS photo_public_id TEXT,
  ADD COLUMN IF NOT EXISTS legacy_scholar_number VARCHAR(40),
  ADD COLUMN IF NOT EXISTS admission_application_id INT REFERENCES onboarding_applications(id) ON DELETE SET NULL;

-- Preserve all historical/mixed scholar numbers so logins & lookups never break
CREATE TABLE IF NOT EXISTS student_scholar_aliases (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  legacy_number VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, legacy_number)
);

CREATE INDEX IF NOT EXISTS idx_student_scholar_aliases_lookup
  ON student_scholar_aliases (legacy_number);

INSERT INTO student_scholar_aliases (school_id, student_id, legacy_number)
SELECT s.school_id, s.id, s.scholar_number
FROM students s
ON CONFLICT (school_id, legacy_number) DO NOTHING;

-- Safely normalize legacy mixed prefixes ONLY once (rows with legacy_scholar_number IS NULL)
WITH to_normalize AS (
  SELECT s.id,
         s.school_id,
         s.scholar_number,
         COALESCE(NULLIF(TRIM(ss.scholar_prefix), ''), 'ADM') AS prefix,
         COALESCE(NULLIF(ss.scholar_separator, ''), '-') AS sep,
         COALESCE(ss.scholar_include_year, TRUE) AS inc_yr,
         COALESCE(ss.scholar_padding, 4) AS pad,
         EXTRACT(YEAR FROM COALESCE(s.admission_date, CURRENT_DATE))::int AS adm_yr,
         ROW_NUMBER() OVER (PARTITION BY s.school_id ORDER BY s.id ASC) AS seq_pos
  FROM students s
  JOIN school_settings ss ON ss.school_id = s.school_id
  WHERE s.legacy_scholar_number IS NULL
)
UPDATE students st
SET legacy_scholar_number = st.scholar_number,
    scholar_number = CASE
      WHEN tn.inc_yr THEN
        tn.prefix || tn.sep || tn.adm_yr::text || tn.sep || LPAD(tn.seq_pos::text, tn.pad, '0')
      ELSE
        tn.prefix || tn.sep || LPAD(tn.seq_pos::text, tn.pad, '0')
    END
FROM to_normalize tn
WHERE st.id = tn.id;

-- 3. Add enrollment_number on enrollments + unique index + backfill
ALTER TABLE enrollments
  ADD COLUMN IF NOT EXISTS enrollment_number VARCHAR(50);

WITH missing_enr AS (
  SELECT e.id,
         e.school_id,
         COALESCE(NULLIF(TRIM(ss.enrollment_prefix), ''), 'ENR') AS prefix,
         COALESCE(NULLIF(ss.scholar_separator, ''), '-') AS sep,
         COALESCE(ss.scholar_padding, 4) AS pad,
         EXTRACT(YEAR FROM COALESCE(e.enrolled_at, NOW()))::int AS yr,
         ROW_NUMBER() OVER (PARTITION BY e.school_id ORDER BY e.id ASC) AS rn
  FROM enrollments e
  JOIN school_settings ss ON ss.school_id = e.school_id
  WHERE e.enrollment_number IS NULL
)
UPDATE enrollments en
SET enrollment_number = me.prefix || me.sep || me.yr::text || me.sep || LPAD(me.rn::text, me.pad, '0')
FROM missing_enr me
WHERE en.id = me.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_enrollments_school_number
  ON enrollments (school_id, enrollment_number)
  WHERE enrollment_number IS NOT NULL;

UPDATE school_settings ss
SET scholar_next_seq = GREATEST(
      ss.scholar_next_seq,
      COALESCE((SELECT COUNT(*)::int + 1 FROM students st WHERE st.school_id = ss.school_id), 1)
    ),
    enrollment_next_seq = GREATEST(
      ss.enrollment_next_seq,
      COALESCE((SELECT COUNT(*)::int + 1 FROM enrollments en WHERE en.school_id = ss.school_id), 1)
    );

-- 4. Configurable Admission Document Policy Matrix per school
CREATE TABLE IF NOT EXISTS admission_document_policies (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  document_code VARCHAR(50) NOT NULL,
  document_name VARCHAR(120) NOT NULL,
  requirement_level VARCHAR(20) NOT NULL
    CHECK (requirement_level IN ('required', 'conditional', 'school_policy', 'optional')),
  board VARCHAR(40) NOT NULL DEFAULT 'ALL',
  admission_type VARCHAR(30) NOT NULL DEFAULT 'all'
    CHECK (admission_type IN ('all', 'fresh', 'transfer', 'mid_term', 'cbse_class10_transfer')),
  min_class_order INT,
  max_class_order INT,
  condition_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, document_code, board, admission_type)
);

CREATE INDEX IF NOT EXISTS idx_adm_doc_policies_school
  ON admission_document_policies (school_id, board, admission_type, is_active);

INSERT INTO admission_document_policies
  (school_id, document_code, document_name, requirement_level, board, admission_type, condition_notes)
SELECT s.id, p.document_code, p.document_name, p.requirement_level, p.board, p.admission_type, p.condition_notes
FROM schools s
CROSS JOIN (
  VALUES
    ('birth_certificate', 'Birth Certificate', 'conditional', 'ALL', 'fresh', 'Required for primary/nursery when available; missing document never auto-rejects application.'),
    ('passport_photo', 'Passport Photograph', 'school_policy', 'ALL', 'all', 'Recent passport-size photograph for student profile & ID card.'),
    ('transfer_certificate', 'Transfer Certificate (TC)', 'conditional', 'ALL', 'transfer', 'Applicable for transfer admissions; missing TC never auto-rejects (provisional clearance allowed).'),
    ('cbse_tc_countersigned', 'CBSE Countersigned TC & Prev Class Registration', 'conditional', 'CBSE', 'cbse_class10_transfer', 'Class 10 CBSE transfer check: countersigned TC, CBSE registration card, and direct transfer approval note.'),
    ('report_card', 'Previous Class Report Card / Marksheet', 'school_policy', 'ALL', 'transfer', 'Academic promotion record from previous school.'),
    ('address_proof', 'Address Proof', 'optional', 'ALL', 'all', 'Optional address document; never blocks submission.'),
    ('medical_fitness', 'Medical Fitness Certificate', 'optional', 'ALL', 'all', 'Optional health & allergy declaration; never blocks submission.')
) AS p(document_code, document_name, requirement_level, board, admission_type, condition_notes)
ON CONFLICT (school_id, document_code, board, admission_type) DO NOTHING;

-- 5. Extend onboarding_applications for 5-step admissions & duplicate prevention
ALTER TABLE onboarding_applications
  ADD COLUMN IF NOT EXISTS application_number VARCHAR(40),
  ADD COLUMN IF NOT EXISTS academic_year_id INT REFERENCES academic_years(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS class_id INT REFERENCES classes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS section_id INT REFERENCES sections(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS board VARCHAR(40) NOT NULL DEFAULT 'CBSE',
  ADD COLUMN IF NOT EXISTS admission_type VARCHAR(30) NOT NULL DEFAULT 'fresh',
  ADD COLUMN IF NOT EXISTS step_completed SMALLINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS parent_otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS approval_checklist JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_student_application
  ON onboarding_applications (school_id, LOWER(applicant_name), contact_phone, academic_year_id)
  WHERE applicant_type = 'student'
    AND academic_year_id IS NOT NULL
    AND status IN ('pending', 'verified', 'approved');

-- 6. Private Admission Documents (public_id only, short-lived signed URLs, verification tracking)
CREATE TABLE IF NOT EXISTS admission_documents (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  application_id INT NOT NULL REFERENCES onboarding_applications(id) ON DELETE CASCADE,
  document_code VARCHAR(50) NOT NULL,
  document_label VARCHAR(120) NOT NULL,
  requirement_level VARCHAR(20) NOT NULL DEFAULT 'optional',
  storage_provider VARCHAR(30) NOT NULL DEFAULT 'cloudinary_private'
    CHECK (storage_provider IN ('cloudinary_private', 'local_private')),
  public_id TEXT NOT NULL,
  resource_type VARCHAR(20) NOT NULL DEFAULT 'raw',
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(80) NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  verification_status VARCHAR(30) NOT NULL DEFAULT 'uploaded'
    CHECK (verification_status IN ('uploaded', 'verified', 'rejected', 'reupload_requested')),
  original_seen BOOLEAN NOT NULL DEFAULT FALSE,
  verification_notes TEXT,
  reject_reason TEXT,
  verified_by INT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  uploaded_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adm_docs_app_school
  ON admission_documents (school_id, application_id, document_code);

-- 7. Student Certificates (TC, Migration, Character, Bonafide, Study)
CREATE TABLE IF NOT EXISTS student_certificates (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  certificate_type VARCHAR(30) NOT NULL
    CHECK (certificate_type IN ('tc', 'migration', 'character', 'bonafide', 'study')),
  certificate_number VARCHAR(50) NOT NULL,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  academic_year_id INT REFERENCES academic_years(id) ON DELETE SET NULL,
  last_class_id INT REFERENCES classes(id) ON DELETE SET NULL,
  reason TEXT,
  conduct VARCHAR(60) NOT NULL DEFAULT 'Good',
  remarks TEXT,
  is_alumni BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  issued_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, certificate_number)
);

CREATE INDEX IF NOT EXISTS idx_student_certificates_school_type
  ON student_certificates (school_id, certificate_type, created_at DESC);

INSERT INTO student_certificates
  (school_id, student_id, certificate_type, certificate_number, issue_date, last_class_id, reason, conduct, remarks, is_alumni, issued_by, created_at)
SELECT tc.school_id, tc.student_id, 'tc', tc.tc_number, tc.issue_date, tc.last_class_id, tc.reason, tc.conduct, tc.remarks, tc.is_alumni, tc.issued_by, tc.created_at
FROM student_transfer_certificates tc
ON CONFLICT (school_id, certificate_number) DO NOTHING;
