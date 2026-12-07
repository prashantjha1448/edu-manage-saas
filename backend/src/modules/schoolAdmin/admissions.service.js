import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';

export const DEFAULT_DOCUMENT_POLICIES = [
  {
    document_code: 'birth_certificate',
    document_name: 'Birth Certificate',
    requirement_level: 'conditional',
    board: 'ALL',
    admission_type: 'fresh',
    condition_notes:
      'Required for primary/nursery when available; missing document never auto-rejects application.',
  },
  {
    document_code: 'passport_photo',
    document_name: 'Passport Photograph',
    requirement_level: 'school_policy',
    board: 'ALL',
    admission_type: 'all',
    condition_notes: 'Recent passport-size photograph for student profile & ID card.',
  },
  {
    document_code: 'transfer_certificate',
    document_name: 'Transfer Certificate (TC)',
    requirement_level: 'conditional',
    board: 'ALL',
    admission_type: 'transfer',
    condition_notes:
      'Applicable for transfer admissions; missing TC never auto-rejects (provisional clearance allowed).',
  },
  {
    document_code: 'cbse_tc_countersigned',
    document_name: 'CBSE Countersigned TC & Prev Class Registration',
    requirement_level: 'conditional',
    board: 'CBSE',
    admission_type: 'cbse_class10_transfer',
    condition_notes:
      'Class 10 CBSE transfer check: countersigned TC, CBSE registration card, and direct transfer approval note.',
    is_statutory: true,
  },
  {
    document_code: 'report_card',
    document_name: 'Previous Class Report Card / Marksheet',
    requirement_level: 'school_policy',
    board: 'ALL',
    admission_type: 'transfer',
    condition_notes: 'Academic promotion record from previous school.',
  },
  {
    document_code: 'address_proof',
    document_name: 'Address Proof',
    requirement_level: 'optional',
    board: 'ALL',
    admission_type: 'all',
    condition_notes: 'Optional address document; never blocks submission.',
  },
  {
    document_code: 'medical_fitness',
    document_name: 'Medical Fitness Certificate',
    requirement_level: 'optional',
    board: 'ALL',
    admission_type: 'all',
    condition_notes: 'Optional health & allergy declaration; never blocks submission.',
    is_statutory: false,
  },
  {
    document_code: 'vaccination_record',
    document_name: 'Immunization / Vaccination Record',
    requirement_level: 'school_policy',
    board: 'ALL',
    admission_type: 'fresh',
    condition_notes: 'Recommended for Nursery / Kindergarten / Primary admissions.',
    is_statutory: false,
  },
  {
    document_code: 'age_declaration',
    document_name: 'Parent Age Declaration Affidavit',
    requirement_level: 'conditional',
    board: 'ALL',
    admission_type: 'fresh',
    condition_notes: 'Used when Birth Certificate is temporarily unavailable.',
    is_statutory: false,
  },
  {
    document_code: 'ews_income_certificate',
    document_name: 'EWS / Income Certificate',
    requirement_level: 'conditional',
    board: 'ALL',
    admission_type: 'all',
    condition_notes: 'Conditional if applying under fee concession or reserved quota.',
    is_statutory: false,
  },
  {
    document_code: 'disability_certificate',
    document_name: 'Disability / Special Needs Certificate',
    requirement_level: 'conditional',
    board: 'ALL',
    admission_type: 'all',
    condition_notes: 'Conditional if special learning accommodations are requested.',
    is_statutory: false,
  },
  {
    document_code: 'relocation_proof',
    document_name: 'Parent Relocation / Transfer Order Proof',
    requirement_level: 'conditional',
    board: 'CBSE',
    admission_type: 'cbse_class10_transfer',
    condition_notes: 'Required for CBSE Class 10 mid-session / inter-city transfer justification.',
    is_statutory: true,
  },
  {
    document_code: 'migration_certificate',
    document_name: 'Previous Board Migration Certificate',
    requirement_level: 'conditional',
    board: 'CBSE',
    admission_type: 'cbse_class10_transfer',
    condition_notes: 'Required when transferring from another recognized board into Class 10 CBSE.',
    is_statutory: false,
  },
];

export const ensureAdmissionDefaultsTx = async (schoolId, db = pool) => {
  await db.query(
    `INSERT INTO school_settings (school_id) VALUES ($1) ON CONFLICT (school_id) DO NOTHING`,
    [schoolId]
  );

  for (const p of DEFAULT_DOCUMENT_POLICIES) {
    await db.query(
      `INSERT INTO admission_document_policies
         (school_id, document_code, document_name, requirement_level, board, admission_type, condition_notes, is_statutory)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (school_id, document_code, board, admission_type) DO UPDATE
         SET is_statutory = admission_document_policies.is_statutory OR EXCLUDED.is_statutory`,
      [
        schoolId,
        p.document_code,
        p.document_name,
        p.requirement_level,
        p.board,
        p.admission_type,
        p.condition_notes,
        Boolean(p.is_statutory),
      ]
    );
  }
};

export const formatSequenceNumber = ({
  prefix = 'ADM',
  separator = '-',
  includeYear = true,
  padding = 4,
  seq = 1,
  year = new Date().getFullYear(),
}) => {
  const cleanPrefix = String(prefix || 'ADM').trim().toUpperCase();
  const sep = separator === undefined || separator === null ? '-' : String(separator);
  const padWidth = Math.min(8, Math.max(2, Number(padding) || 4));
  const paddedSeq = String(seq).padStart(padWidth, '0');
  if (includeYear) {
    return `${cleanPrefix}${sep}${year}${sep}${paddedSeq}`;
  }
  return `${cleanPrefix}${sep}${paddedSeq}`;
};

export const generateNextScholarAndEnrollmentNumbersTx = async (
  client,
  { schoolId, customScholarNumber = null }
) => {
  await client.query(
    `INSERT INTO school_settings (school_id) VALUES ($1) ON CONFLICT (school_id) DO NOTHING`,
    [schoolId]
  );

  const { rows } = await client.query(
    `SELECT * FROM school_settings WHERE school_id = $1 FOR UPDATE`,
    [schoolId]
  );
  const settings = rows[0];
  const year = new Date().getFullYear();

  let scholarSeq = Number(settings.scholar_next_seq || 1);
  let scholarNumber = customScholarNumber ? String(customScholarNumber).trim() : null;

  if (!scholarNumber) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const candidate = formatSequenceNumber({
        prefix: settings.scholar_prefix || settings.admission_prefix || 'ADM',
        separator: settings.scholar_separator ?? '-',
        includeYear: settings.scholar_include_year !== false,
        padding: settings.scholar_padding || 4,
        seq: scholarSeq,
        year,
      });
      const dupCheck = await client.query(
        `SELECT 1 FROM students WHERE school_id = $1 AND scholar_number = $2
         UNION ALL
         SELECT 1 FROM student_scholar_aliases WHERE school_id = $1 AND legacy_number = $2
         LIMIT 1`,
        [schoolId, candidate]
      );
      scholarSeq += 1;
      if (!dupCheck.rows[0]) {
        scholarNumber = candidate;
        break;
      }
    }
    if (!scholarNumber) {
      throw new ApiError(500, 'Unable to allocate unique scholar number');
    }
  }

  let enrSeq = Number(settings.enrollment_next_seq || 1);
  let enrollmentNumber = null;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = formatSequenceNumber({
      prefix: settings.enrollment_prefix || 'ENR',
      separator: settings.scholar_separator ?? '-',
      includeYear: true,
      padding: settings.scholar_padding || 4,
      seq: enrSeq,
      year,
    });
    const dupEnr = await client.query(
      `SELECT 1 FROM enrollments WHERE school_id = $1 AND enrollment_number = $2 LIMIT 1`,
      [schoolId, candidate]
    );
    enrSeq += 1;
    if (!dupEnr.rows[0]) {
      enrollmentNumber = candidate;
      break;
    }
  }
  if (!enrollmentNumber) {
    throw new ApiError(500, 'Unable to allocate unique enrollment number');
  }

  await client.query(
    `UPDATE school_settings
     SET scholar_next_seq = $2,
         enrollment_next_seq = $3,
         updated_at = NOW()
     WHERE school_id = $1`,
    [schoolId, scholarSeq, enrSeq]
  );

  return { scholarNumber, enrollmentNumber };
};

export const generateNextCertificateNumberTx = async (
  client,
  { schoolId, certificateType = 'tc', defaultPrefix = 'TC' }
) => {
  await ensureAdmissionDefaultsTx(schoolId, client);
  const { rows } = await client.query(
    `SELECT tc_prefix, scholar_separator, scholar_padding, certificate_counters
     FROM school_settings WHERE school_id = $1 FOR UPDATE`,
    [schoolId]
  );
  const st = rows[0] || {};
  const year = new Date().getFullYear();
  const counters = { ...(st.certificate_counters || {}) };
  const prefix =
    certificateType === 'tc'
      ? st.tc_prefix || defaultPrefix
      : defaultPrefix;
  let seq = Number(counters[certificateType] || 1);
  let certNumber = null;

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = formatSequenceNumber({
      prefix,
      separator: st.scholar_separator ?? '-',
      includeYear: true,
      padding: st.scholar_padding || 4,
      seq,
      year,
    });
    const dup = await client.query(
      `SELECT 1 FROM student_certificates WHERE school_id = $1 AND certificate_number = $2 LIMIT 1`,
      [schoolId, candidate]
    );
    seq += 1;
    if (!dup.rows[0]) {
      certNumber = candidate;
      break;
    }
  }
  if (!certNumber) {
    throw new ApiError(500, 'Unable to allocate unique certificate number');
  }
  counters[certificateType] = seq;
  await client.query(
    `UPDATE school_settings SET certificate_counters = $2::jsonb, updated_at = NOW() WHERE school_id = $1`,
    [schoolId, JSON.stringify(counters)]
  );
  return certNumber;
};

export const evaluateApplicationChecklist = ({ policies = [], docs = [], board = 'CBSE', admissionType = 'fresh', classOrder = null }) => {
  const docByCode = new Map();
  for (const d of docs) {
    docByCode.set(d.document_code, d);
  }

  const applicablePolicies = policies.filter((p) => {
    if (p.is_active === false) return false;
    const boardMatches = p.board === 'ALL' || String(p.board).toUpperCase() === String(board || 'CBSE').toUpperCase();
    const typeMatches = p.admission_type === 'all' || p.admission_type === admissionType;
    const classMinOk = !p.min_class_order || !classOrder || Number(classOrder) >= Number(p.min_class_order);
    const classMaxOk = !p.max_class_order || !classOrder || Number(classOrder) <= Number(p.max_class_order);
    return boardMatches && typeMatches && classMinOk && classMaxOk;
  });

  const checklist = applicablePolicies.map((p) => {
    const uploaded = docByCode.get(p.document_code) || null;
    const blocksSubmission = false; // Optional/conditional missing TC or birth certificate NEVER blocks submit or auto-rejects
    return {
      policyId: p.id,
      documentCode: p.document_code,
      documentName: p.document_name,
      requirementLevel: p.requirement_level,
      isStatutory: Boolean(p.is_statutory),
      conditionNotes: p.condition_notes,
      uploadedDocument: uploaded,
      status: uploaded ? uploaded.verification_status : 'missing',
      blocksSubmission,
      nonBlockingFollowUp:
        ['transfer_certificate', 'birth_certificate', 'cbse_tc_countersigned'].includes(p.document_code) && !uploaded,
    };
  });

  const isCbseClass10Transfer =
    String(board || '').toUpperCase() === 'CBSE' && admissionType === 'cbse_class10_transfer';

  return {
    checklist,
    cbseClass10ChecksRequired: isCbseClass10Transfer,
    autoReject: false, // Missing TC or birth certificate must never auto-reject
    missingRequiredOrConditional: checklist
      .filter((c) => !c.uploadedDocument && c.requirementLevel !== 'optional')
      .map((c) => c.documentCode),
  };
};
