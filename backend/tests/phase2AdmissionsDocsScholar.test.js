import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { signAccessToken } from '../src/utils/jwt.js';
import { cacheKeys, invalidateCache } from '../src/utils/cache.js';
import { ensureSchoolRbacSeeded } from '../src/middlewares/rbac.middleware.js';
import { assertAllowedPrivateDocument } from '../src/utils/cloudinary.js';
import {
  DEFAULT_DOCUMENT_POLICIES,
  evaluateApplicationChecklist,
  formatSequenceNumber,
} from '../src/modules/schoolAdmin/admissions.service.js';
import { findUsersByCode } from '../src/modules/auth/auth.repository.js';

describe('Phase 2 — Scholar Number Formatting & Document Policy Unit Tests', () => {
  it('formats sequential scholar numbers with custom prefix, separator, year, and padding', () => {
    assert.equal(
      formatSequenceNumber({ prefix: 'chh', separator: '-', includeYear: true, padding: 4, seq: 7, year: 2026 }),
      'CHH-2026-0007'
    );
    assert.equal(
      formatSequenceNumber({ prefix: 'SCH', separator: '/', includeYear: false, padding: 5, seq: 42 }),
      'SCH/00042'
    );
  });

  it('keeps optional and missing TC / birth certificate non-blocking and flags CBSE Class 10 transfer checks', () => {
    const policies = DEFAULT_DOCUMENT_POLICIES.map((p, idx) => ({ id: idx + 1, is_active: true, ...p }));
    const res = evaluateApplicationChecklist({
      policies,
      docs: [],
      board: 'CBSE',
      admissionType: 'cbse_class10_transfer',
      classOrder: 10,
    });
    assert.equal(res.autoReject, false);
    assert.equal(res.cbseClass10ChecksRequired, true);
    assert.ok(res.checklist.every((item) => item.blocksSubmission === false));
    assert.ok(res.checklist.some((item) => item.documentCode === 'cbse_tc_countersigned'));
  });

  it('blocks personal ID filenames like Aadhaar/Passport doc while allowing student passport_photo upload', () => {
    assert.doesNotThrow(() =>
      assertAllowedPrivateDocument({
        scopeType: 'admission_application',
        documentType: 'passport_photo',
        originalFilename: 'passport_photo.jpg',
      })
    );
    assert.throws(() =>
      assertAllowedPrivateDocument({
        scopeType: 'admission_application',
        documentType: 'address_proof',
        originalFilename: 'director_aadhaar.pdf',
      })
    );
    assert.throws(() =>
      assertAllowedPrivateDocument({
        scopeType: 'admission_application',
        documentType: 'address_proof',
        originalFilename: 'passport.pdf',
      })
    );
  });
});

describe('Phase 2 — Admissions 5-Step, Private Docs, Policies, Scholar Format & 5 Certificates (Live Neon)', () => {
  let server;
  let baseUrl;
  let dbReady = false;

  let schoolA;
  let schoolB;
  let adminA;
  let adminB;
  let librarianA;
  let adminAToken;
  let adminBToken;
  let librarianAToken;
  const extraUserIds = [];

  let yearA;
  let class10A;
  let sectionAA;
  let class11A;
  let section11A;
  let appId;
  let uploadedDocId;
  let admittedStudentId;
  let generatedScholarNo;

  const request = async (path, { method = 'GET', token, body, headers = {}, rawBody } = {}) => {
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(rawBody !== undefined ? { body: rawBody } : body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { rawText: text };
    }
    return { status: res.status, json, headers: res.headers };
  };

  before(async () => {
    try {
      await new Promise((resolve) => {
        server = app.listen(0, () => {
          baseUrl = `http://127.0.0.1:${server.address().port}`;
          resolve();
        });
      });

      if (!process.env.NEON_DATABASE_URL) return;
      try {
        await pool.query('SELECT 1');
        dbReady = true;
      } catch {
        return;
      }

    const suffix = Date.now().toString().slice(-6);
    const passHash = await bcrypt.hash('Phase2#Pass123', 4);
    const { rows: plans } = await pool.query(`SELECT id, default_max_students, default_max_storage_mb FROM plans WHERE code = 'growth' LIMIT 1`);
    const growthPlan = plans[0];

    const insertSchool = async (name, code) => {
      const { rows } = await pool.query(
        `INSERT INTO schools (name, code, email, phone) VALUES ($1, $2, $3, $4) RETURNING id`,
        [name, code, `${code.toLowerCase()}@test.local`, `+919870${suffix}`]
      );
      const sid = rows[0].id;
      await pool.query(
        `INSERT INTO school_licenses (school_id, plan_id, starts_at, ends_at, status, max_students, max_teachers, max_admins, max_storage_mb)
         VALUES ($1, $2, NOW() - INTERVAL '1 day', NOW() + INTERVAL '365 days', 'active', $3, 50, 5, $4)`,
        [sid, growthPlan.id, growthPlan.default_max_students, growthPlan.default_max_storage_mb]
      );
      await pool.query(`INSERT INTO school_settings (school_id) VALUES ($1) ON CONFLICT (school_id) DO NOTHING`, [sid]);
      await ensureSchoolRbacSeeded(sid);
      return sid;
    };

    schoolA = await insertSchool(`Phase2 Alpha ${suffix}`, `P2A-${suffix}`);
    schoolB = await insertSchool(`Phase2 Beta ${suffix}`, `P2B-${suffix}`);

    const insertUser = async (name, email, schoolId, role) => {
      const { rows } = await pool.query(
        `INSERT INTO users (name, email, password_hash, is_active, account_status, onboarding_status, primary_school_id)
         VALUES ($1, $2, $3, TRUE, 'active', 'active', $4) RETURNING id`,
        [name, email, passHash, schoolId]
      );
      const uid = rows[0].id;
      await pool.query(
        `INSERT INTO user_school_roles (user_id, school_id, role, is_active) VALUES ($1, $2, $3, TRUE)`,
        [uid, schoolId, role]
      );
      return uid;
    };

    adminA = await insertUser('Admin A', `adm.a.${suffix}@test.local`, schoolA, 'admin');
    adminB = await insertUser('Admin B', `adm.b.${suffix}@test.local`, schoolB, 'admin');
    librarianA = await insertUser('Librarian A', `lib.a.${suffix}@test.local`, schoolA, 'librarian');
    adminAToken = signAccessToken({ userId: adminA, clientType: 'web' });
    adminBToken = signAccessToken({ userId: adminB, clientType: 'web' });
    librarianAToken = signAccessToken({ userId: librarianA, clientType: 'web' });

    const { rows: yrs } = await pool.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
       VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE) RETURNING id`,
      [schoolA]
    );
    yearA = yrs[0].id;

    const { rows: cls10 } = await pool.query(
      `INSERT INTO classes (school_id, academic_year_id, name, display_order, allow_student_login, is_active)
       VALUES ($1, $2, 'Class 10', 10, TRUE, TRUE) RETURNING id`,
      [schoolA, yearA]
    );
    class10A = cls10[0].id;

    const { rows: sec10 } = await pool.query(
      `INSERT INTO sections (school_id, class_id, name, display_order, capacity, is_active)
       VALUES ($1, $2, 'A', 1, 40, TRUE) RETURNING id`,
      [schoolA, class10A]
    );
    sectionAA = sec10[0].id;

    const { rows: cls11 } = await pool.query(
      `INSERT INTO classes (school_id, academic_year_id, name, display_order, allow_student_login, is_active)
       VALUES ($1, $2, 'Class 11 Science', 11, TRUE, TRUE) RETURNING id`,
      [schoolA, yearA]
    );
    class11A = cls11[0].id;

    const { rows: sec11 } = await pool.query(
      `INSERT INTO sections (school_id, class_id, name, display_order, capacity, is_active)
       VALUES ($1, $2, 'Sci-A', 1, 40, TRUE) RETURNING id`,
      [schoolA, class11A]
    );
    section11A = sec11[0].id;
    } catch (err) {
      console.error('PHASE2 TEST BEFORE ERROR:', err);
      throw err;
    }
  });

  after(async () => {
    try {
      if (dbReady) {
        const sids = [schoolA, schoolB].filter(Boolean);
        for (const sid of sids) {
          await pool.query(`DELETE FROM student_certificates WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM student_transfer_certificates WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM admission_documents WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM onboarding_applications WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM admission_enquiries WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM admission_document_policies WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM enrollments WHERE school_id = $1`, [sid]);
          await pool.query(
            `DELETE FROM parent_student_relationships
             WHERE student_id IN (SELECT id FROM students WHERE school_id = $1)`,
            [sid]
          );
          await pool.query(`DELETE FROM student_scholar_aliases WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM students WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM sections WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM classes WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM academic_years WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM audit_logs WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM user_school_role_assignments WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_role_granular_permissions WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_roles WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_departments WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM user_school_roles WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_module_overrides WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_settings WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_licenses WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM schools WHERE id = $1`, [sid]);
          await invalidateCache(cacheKeys.schoolLicense(sid));
        }

        const { rows: appUsers } = await pool.query(
          `SELECT id FROM users WHERE primary_school_id = ANY($1::int[])`,
          [sids]
        );
        const allUserIds = [...new Set([adminA, adminB, librarianA, ...extraUserIds, ...appUsers.map((u) => u.id)])].filter(Boolean);
        await pool.query(`DELETE FROM otp_verifications WHERE identifier LIKE 'rohan.%@test.local'`);
        if (allUserIds.length > 0) {
          await pool.query(`DELETE FROM parents WHERE user_id = ANY($1::int[])`, [allUserIds]);
          await pool.query(`DELETE FROM login_history WHERE user_id = ANY($1::int[])`, [allUserIds]);
          await pool.query(`DELETE FROM refresh_tokens WHERE user_id = ANY($1::int[])`, [allUserIds]);
          await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [allUserIds]);
        }
      }
    } finally {
      if (server) {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
      }
      await pool.end().catch(() => {});
    }
  });

  it('configures scholar format & document policies and enforces plan/role gating', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    const upd = await request(`/schools/${schoolA}/admin/erp/reports/settings`, {
      method: 'PUT',
      token: adminAToken,
      body: {
        schoolBoard: 'CBSE',
        scholarPrefix: 'P2S',
        scholarSeparator: '/',
        scholarIncludeYear: true,
        scholarPadding: 4,
        scholarNextSeq: 10,
        enrollmentPrefix: 'EN2',
        enrollmentNextSeq: 5,
      },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.data.scholar_prefix, 'P2S');
    assert.equal(upd.json.data.scholar_next_seq, 10);

    const polRes = await request(
      `/schools/${schoolA}/admin/erp/lifecycle/document-policies?board=CBSE&admissionType=cbse_class10_transfer&classId=${class10A}`,
      { token: adminAToken }
    );
    assert.equal(polRes.status, 200);
    assert.equal(polRes.json.data.evaluated.cbseClass10ChecksRequired, true);
    assert.equal(polRes.json.data.evaluated.autoReject, false);

    // Statutory policy cannot be weakened to optional or disabled (400)
    const weakStatutory = await request(`/schools/${schoolA}/admin/erp/lifecycle/document-policies`, {
      method: 'PUT',
      token: adminAToken,
      body: {
        documentCode: 'cbse_tc_countersigned',
        documentName: 'CBSE Countersigned TC',
        requirementLevel: 'optional',
        board: 'CBSE',
        admissionType: 'cbse_class10_transfer',
        isActive: true,
      },
    });
    assert.equal(weakStatutory.status, 400);

    // Librarian without admissions.* permission is blocked (403)
    const libBlocked = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications`, {
      token: librarianAToken,
    });
    assert.equal(libBlocked.status, 403);

    // Admission Officer gets ONLY admissions + certificates permissions and cannot access finance
    const aoRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, is_active, account_status, onboarding_status, primary_school_id)
       VALUES ('Officer A', $1, $2, TRUE, 'active', 'active', $3) RETURNING id`,
      [`ao.a.${Date.now()}@test.local`, await bcrypt.hash('Pass#123', 4), schoolA]
    );
    const aoUserId = aoRes.rows[0].id;
    extraUserIds.push(aoUserId);
    await pool.query(
      `INSERT INTO user_school_role_assignments (school_id, user_id, role_id, is_active, principal_verified)
       SELECT $1, $2, id, TRUE, TRUE
       FROM school_roles
       WHERE school_id = $1 AND code = 'admission_officer'
       LIMIT 1`,
      [schoolA, aoUserId]
    );
    const aoToken = signAccessToken({ userId: aoUserId, clientType: 'web' });
    const aoOk = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications`, { token: aoToken });
    assert.equal(aoOk.status, 200);
    const aoFinBlocked = await request(`/schools/${schoolA}/admin/erp/finance/fees/structures`, { token: aoToken });
    assert.equal(aoFinBlocked.status, 403);

    // Plan module override blocking 'admissions' returns 403 even for School Admin
    await pool.query(
      `INSERT INTO school_module_overrides (school_id, module_code, is_enabled, reason)
       VALUES ($1, 'admissions', FALSE, 'Phase 2 override test')
       ON CONFLICT (school_id, module_code) DO UPDATE SET is_enabled = FALSE`,
      [schoolA]
    );
    await invalidateCache(cacheKeys.schoolLicense(schoolA));

    const modBlocked = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications`, {
      token: adminAToken,
    });
    assert.equal(modBlocked.status, 403);

    await pool.query(`DELETE FROM school_module_overrides WHERE school_id = $1 AND module_code = 'admissions'`, [schoolA]);
    await invalidateCache(cacheKeys.schoolLicense(schoolA));
  });

  it('runs 5-step admission, blocks duplicate, secures private docs with HMAC signed URLs, and generates sequential scholar no without TC blocking', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    // Step 1: Create CBSE Class 10 transfer application
    const createRes = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications`, {
      method: 'POST',
      token: adminAToken,
      body: {
        applicantName: 'Rohan Candidate',
        contactPhone: '9876501234',
        contactEmail: `rohan.${Date.now()}@test.local`,
        dob: '2011-08-14',
        gender: 'male',
        academicYearId: yearA,
        classId: class10A,
        sectionId: sectionAA,
        board: 'CBSE',
        admissionType: 'cbse_class10_transfer',
        parentName: 'Rajesh Candidate',
        parentRelationship: 'father',
        enableStudentLogin: true,
        studentEmail: `rohan.stu.${Date.now()}@test.local`,
        stepCompleted: 1,
      },
    });
    assert.equal(createRes.status, 201);
    appId = createRes.json.data.application.id;
    assert.equal(createRes.json.data.checklistEvaluation.cbseClass10ChecksRequired, true);
    assert.equal(createRes.json.data.checklistEvaluation.autoReject, false);

    // Duplicate active application for same student + phone + year blocked with 409
    const dupRes = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications`, {
      method: 'POST',
      token: adminAToken,
      body: {
        applicantName: 'Rohan Candidate',
        contactPhone: '9876501234',
        dob: '2011-08-14',
        gender: 'male',
        academicYearId: yearA,
        classId: class10A,
        board: 'CBSE',
        admissionType: 'fresh',
      },
    });
    assert.equal(dupRes.status, 409);

    // Cross-tenant isolation: School B admin cannot inspect School A application
    const crossApp = await request(`/schools/${schoolB}/admin/erp/lifecycle/applications/${appId}`, {
      token: adminBToken,
    });
    assert.equal(crossApp.status, 404);

    // Step 2: Send & verify Parent OTP
    const sendOtp = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/send-parent-otp`, {
      method: 'POST',
      token: adminAToken,
    });
    assert.equal(sendOtp.status, 200);
    assert.ok(sendOtp.json.data.devOtp);

    // Immediate resend triggers 30s cooldown (429)
    const resendCooldown = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/send-parent-otp`, {
      method: 'POST',
      token: adminAToken,
    });
    assert.equal(resendCooldown.status, 429);

    const verifyOtp = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/verify-parent-otp`, {
      method: 'POST',
      token: adminAToken,
      body: { otp: sendOtp.json.data.devOtp },
    });
    assert.equal(verifyOtp.status, 200);
    assert.equal(verifyOtp.json.data.parent_otp_verified, true);

    // OTP cannot be reused (400)
    const reuseOtp = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/verify-parent-otp`, {
      method: 'POST',
      token: adminAToken,
      body: { otp: sendOtp.json.data.devOtp },
    });
    assert.equal(reuseOtp.status, 400);

    // Expired OTP rejected (400)
    await pool.query(
      `INSERT INTO otp_verifications (identifier, purpose, otp_hash, expires_at)
       VALUES ($1, 'onboarding', 'expiredhash', NOW() - INTERVAL '5 minutes')`,
      [createRes.json.data.application.contact_email]
    );
    const expiredOtp = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/verify-parent-otp`, {
      method: 'POST',
      token: adminAToken,
      body: { otp: '111111' },
    });
    assert.equal(expiredOtp.status, 400);

    // Class 10 CBSE transfer without previous Class 9 record cannot auto-admit (400)
    const missingCbseRecord = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/admit`, {
      method: 'POST',
      token: adminAToken,
      body: { academicYearId: yearA, classId: class10A, sectionId: sectionAA },
    });
    assert.equal(missingCbseRecord.status, 400);

    // Step 3: Private documents security: raw http URL rejected with 400
    const badDoc = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/documents/register`, {
      method: 'POST',
      token: adminAToken,
      body: {
        documentCode: 'address_proof',
        publicId: 'https://public.example.com/leaked.pdf',
        resourceType: 'raw',
        originalFilename: 'address.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1024,
      },
    });
    assert.equal(badDoc.status, 400);

    // Upload valid private PDF (report_card) intentionally leaving TC & birth_certificate missing
    const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const upDoc = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/documents/upload`, {
      method: 'POST',
      token: adminAToken,
      headers: {
        'Content-Type': 'application/pdf',
        'X-Document-Code': 'report_card',
        'X-Document-Label': 'Report Card',
        'X-File-Name': 'class9_report_card.pdf',
      },
      rawBody: samplePdf,
    });
    assert.equal(upDoc.status, 201);
    uploadedDocId = upDoc.json.data.id;
    assert.ok(!/^https?:\/\//i.test(upDoc.json.data.public_id));

    // Short-lived signed URL streams 200; unsigned/tampered URL returns 401
    const signedRes = await request(`/schools/${schoolA}/admin/erp/lifecycle/documents/${uploadedDocId}/signed-url`, {
      token: adminAToken,
    });
    assert.equal(signedRes.status, 200);
    assert.ok(signedRes.json.data.url.includes('/api/v1/admission-documents/'));

    const streamRes = await fetch(`${baseUrl}${signedRes.json.data.url}`);
    assert.equal(streamRes.status, 200);

    const tamperedRes = await fetch(`${baseUrl}/api/v1/admission-documents/${uploadedDocId}/file?exp=9999999999&sig=bad`);
    assert.equal(tamperedRes.status, 401);

    // Step 4: Document Verification Desk
    const verDoc = await request(`/schools/${schoolA}/admin/erp/lifecycle/documents/${uploadedDocId}/verify`, {
      method: 'PATCH',
      token: adminAToken,
      body: { verificationStatus: 'verified', originalSeen: true, verificationNotes: 'Verified against marksheet' },
    });
    assert.equal(verDoc.status, 200);
    assert.equal(verDoc.json.data.original_seen, true);

    // Step 5: Approve & Enroll Student atomically WITHOUT TC or Birth Certificate -> succeeds!
    const admitRes = await request(`/schools/${schoolA}/admin/erp/lifecycle/applications/${appId}/admit`, {
      method: 'POST',
      token: adminAToken,
      body: {
        academicYearId: yearA,
        classId: class10A,
        sectionId: sectionAA,
        approvalChecklist: { parentVerified: true, cbseClass10ApprovalVerified: true },
        enableStudentLogin: true,
      },
    });
    assert.equal(admitRes.status, 201);
    admittedStudentId = admitRes.json.data.student.id;
    generatedScholarNo = admitRes.json.data.scholarNumber;
    const yr = new Date().getFullYear();
    assert.equal(generatedScholarNo, `P2S/${yr}/0010`);
    assert.equal(admitRes.json.data.enrollmentNumber, `EN2/${yr}/0005`);
    assert.equal(admitRes.json.data.parentLinked, true);

    // Verify legacy scholar alias login resolves cleanly
    await pool.query(`UPDATE students SET legacy_scholar_number = 'LEGACY-OLD-99' WHERE id = $1`, [admittedStudentId]);
    await pool.query(
      `INSERT INTO student_scholar_aliases (school_id, student_id, legacy_number) VALUES ($1, $2, 'LEGACY-OLD-99') ON CONFLICT DO NOTHING`,
      [schoolA, admittedStudentId]
    );
    const matchedByLegacy = await findUsersByCode('LEGACY-OLD-99');
    assert.ok(matchedByLegacy.some((u) => u.school_id === schoolA));
  });

  it('promotes students cleanly and issues & lists all 5 certificate types (tc, migration, character, bonafide, study)', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    const promRes = await request(`/schools/${schoolA}/admin/erp/lifecycle/promote`, {
      method: 'POST',
      token: adminAToken,
      body: {
        studentIds: [admittedStudentId],
        toAcademicYearId: yearA,
        toClassId: class11A,
        toSectionId: section11A,
      },
    });
    assert.equal(promRes.status, 200);
    assert.equal(promRes.json.data.promotedCount, 1);

    for (const certType of ['migration', 'character', 'bonafide', 'study', 'tc']) {
      const res = await request(`/schools/${schoolA}/admin/erp/lifecycle/certificates`, {
        method: 'POST',
        token: adminAToken,
        body: {
          studentId: admittedStudentId,
          certificateType: certType,
          reason: `Issued ${certType} for verification`,
          conduct: 'Exemplary',
          isAlumni: certType === 'tc',
        },
      });
      assert.equal(res.status, 201);
      assert.equal(res.json.data.certificate_type, certType);

      // Verify PDF generation endpoint for each certificate
      const pdfRes = await fetch(
        `${baseUrl}/api/v1/schools/${schoolA}/admin/erp/lifecycle/certificates/${res.json.data.id}/pdf`,
        { headers: { Authorization: `Bearer ${adminAToken}` } }
      );
      assert.equal(pdfRes.status, 200);
      assert.ok(pdfRes.headers.get('content-type')?.includes('application/pdf'));
      const pdfText = await pdfRes.text();
      assert.ok(pdfText.startsWith('%PDF-1.4'));
    }

    const listCerts = await request(`/schools/${schoolA}/admin/erp/lifecycle/certificates`, {
      token: adminAToken,
    });
    assert.equal(listCerts.status, 200);
    const types = new Set((listCerts.json.data.items || []).map((c) => c.certificate_type));
    assert.equal(types.size, 5);
  });
});
