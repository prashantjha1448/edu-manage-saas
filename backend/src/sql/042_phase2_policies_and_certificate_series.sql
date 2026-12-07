-- Migration 042: Statutory Admission Policies, Extended Checklists, & Per-School Certificate Number Series

ALTER TABLE admission_document_policies
  ADD COLUMN IF NOT EXISTS is_statutory BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE admission_document_policies
SET is_statutory = TRUE
WHERE document_code = 'cbse_tc_countersigned'
  AND board = 'CBSE'
  AND admission_type = 'cbse_class10_transfer';

INSERT INTO admission_document_policies
  (school_id, document_code, document_name, requirement_level, board, admission_type, condition_notes, is_statutory)
SELECT s.id, p.document_code, p.document_name, p.requirement_level, p.board, p.admission_type, p.condition_notes, p.is_statutory
FROM schools s
CROSS JOIN (
  VALUES
    ('vaccination_record', 'Immunization / Vaccination Record', 'school_policy', 'ALL', 'fresh', 'Recommended for Nursery / Kindergarten / Primary admissions.', FALSE),
    ('age_declaration', 'Parent Age Declaration Affidavit', 'conditional', 'ALL', 'fresh', 'Used when Birth Certificate is temporarily unavailable.', FALSE),
    ('ews_income_certificate', 'EWS / Income Certificate', 'conditional', 'ALL', 'all', 'Conditional if applying under fee concession or reserved quota.', FALSE),
    ('disability_certificate', 'Disability / Special Needs Certificate', 'conditional', 'ALL', 'all', 'Conditional if special learning accommodations are requested.', FALSE),
    ('relocation_proof', 'Parent Relocation / Transfer Order Proof', 'conditional', 'CBSE', 'cbse_class10_transfer', 'Required for CBSE Class 10 mid-session / inter-city transfer justification.', TRUE),
    ('migration_certificate', 'Previous Board Migration Certificate', 'conditional', 'CBSE', 'cbse_class10_transfer', 'Required when transferring from another recognized board into Class 10 CBSE.', FALSE)
) AS p(document_code, document_name, requirement_level, board, admission_type, condition_notes, is_statutory)
ON CONFLICT (school_id, document_code, board, admission_type) DO NOTHING;

ALTER TABLE school_settings
  ADD COLUMN IF NOT EXISTS certificate_counters JSONB NOT NULL DEFAULT '{}'::jsonb;
