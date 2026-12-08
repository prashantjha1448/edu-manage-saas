import 'dotenv/config';
import { pool } from '../config/db.js';

const seedAdminErp = async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run demo ERP seed script in production');
  }

  const { rows: schools } = await pool.query(
    `SELECT id, code FROM schools WHERE code = 'CHH-DEMO' LIMIT 1`
  );
  if (!schools[0]) {
    console.log('CHH-DEMO school not found. Run npm run seed first.');
    await pool.end();
    return;
  }
  const schoolId = schools[0].id;

  const { rows: adminRows } = await pool.query(
    `SELECT user_id FROM user_school_roles WHERE school_id = $1 AND role = 'admin' LIMIT 1`,
    [schoolId]
  );
  const adminUserId = adminRows[0]?.user_id || null;

  const { rows: yearRows } = await pool.query(
    `SELECT id FROM academic_years WHERE school_id = $1 ORDER BY is_current DESC, id DESC LIMIT 1`,
    [schoolId]
  );
  const yearId = yearRows[0]?.id || null;

  const { rows: classRows } = await pool.query(
    `SELECT id, name FROM classes WHERE school_id = $1 ORDER BY display_order ASC LIMIT 2`,
    [schoolId]
  );
  const classId = classRows[0]?.id || null;

  const { rows: subjectRows } = await pool.query(
    `SELECT id FROM subjects WHERE school_id = $1 LIMIT 1`,
    [schoolId]
  );
  const subjectId = subjectRows[0]?.id || null;

  const { rows: examRows } = await pool.query(
    `SELECT id FROM exams WHERE school_id = $1 LIMIT 1`,
    [schoolId]
  );
  const examId = examRows[0]?.id || null;

  // Phase 1: Settings & Grading Scale
  await pool.query(
    `INSERT INTO school_settings (school_id, working_days, low_attendance_threshold, updated_by)
     VALUES ($1, '{1,2,3,4,5,6}'::smallint[], 75, $2)
     ON CONFLICT (school_id) DO NOTHING`,
    [schoolId, adminUserId]
  );

  const scaleRes = await pool.query(
    `INSERT INTO grading_scales (school_id, name, description, is_default)
     VALUES ($1, 'CBSE 8-Point Scale', 'Standard scholastic grading scale', TRUE)
     ON CONFLICT (school_id, name) DO UPDATE SET is_default = TRUE
     RETURNING id`,
    [schoolId]
  );
  const scaleId = scaleRes.rows[0].id;
  const existingBands = await pool.query('SELECT 1 FROM grading_scale_bands WHERE scale_id = $1 LIMIT 1', [scaleId]);
  if (!existingBands.rows[0]) {
    await pool.query(
      `INSERT INTO grading_scale_bands (scale_id, school_id, min_percentage, max_percentage, grade_label, grade_point, remarks)
       VALUES
         ($1, $2, 91, 100, 'A1', 10, 'Outstanding'),
         ($1, $2, 81, 90.99, 'A2', 9, 'Excellent'),
         ($1, $2, 71, 80.99, 'B1', 8, 'Very Good'),
         ($1, $2, 61, 70.99, 'B2', 7, 'Good'),
         ($1, $2, 51, 60.99, 'C1', 6, 'Above Avg'),
         ($1, $2, 33, 50.99, 'D', 4, 'Pass'),
         ($1, $2, 0, 32.99, 'E', 0, 'Needs Improvement')`,
      [scaleId, schoolId]
    );
  }

  // Phase 3: Enquiry sample
  const enqCheck = await pool.query('SELECT 1 FROM admission_enquiries WHERE school_id = $1 LIMIT 1', [schoolId]);
  if (!enqCheck.rows[0]) {
    await pool.query(
      `INSERT INTO admission_enquiries (school_id, academic_year_id, desired_class_id, student_name, parent_name, phone, source, status, notes, created_by)
       VALUES ($1, $2, $3, 'Ananya Verma', 'Vikram Verma', '+919800001234', 'walk_in', 'new', 'Interested in Class 5 admission', $4)`,
      [schoolId, yearId, classId, adminUserId]
    );
  }

  // Phase 5: Period timings
  await pool.query(
    `INSERT INTO timetable_periods (school_id, period_number, label, start_time, end_time, is_break)
     VALUES
       ($1, 1, 'Period 1', '08:30', '09:15', FALSE),
       ($1, 2, 'Period 2', '09:15', '10:00', FALSE),
       ($1, 3, 'Short Break', '10:00', '10:20', TRUE)
     ON CONFLICT (school_id, period_number) DO NOTHING`,
    [schoolId]
  );

  // Phase 6: Exam schedule sample
  if (examId && classId && subjectId) {
    await pool.query(
      `INSERT INTO exam_schedules (school_id, exam_id, class_id, subject_id, exam_date, start_time, end_time, max_marks, passing_marks, room_number)
       VALUES ($1, $2, $3, $4, CURRENT_DATE + 10, '09:30', '12:30', 100, 33, 'Hall-A')
       ON CONFLICT (exam_id, class_id, subject_id) DO NOTHING`,
      [schoolId, examId, classId, subjectId]
    );
  }

  // Phase 7: Fee Heads & Sample Expense
  await pool.query(
    `INSERT INTO fee_heads (school_id, name, code, description)
     VALUES
       ($1, 'Tuition Fee', 'TUITION', 'Monthly academic tuition fee'),
       ($1, 'Transport Fee', 'TRANSPORT', 'Monthly school bus charge')
     ON CONFLICT (school_id, code) DO NOTHING`,
    [schoolId]
  );

  const expCheck = await pool.query('SELECT 1 FROM school_expenses WHERE school_id = $1 LIMIT 1', [schoolId]);
  if (!expCheck.rows[0]) {
    await pool.query(
      `INSERT INTO school_expenses (school_id, category, title, amount_paise, expense_date, payment_mode, vendor_name, recorded_by)
       VALUES ($1, 'Utilities', 'Campus Electricity & Water', 1450000, CURRENT_DATE - 3, 'bank_transfer', 'State Power Utility', $2)`,
      [schoolId, adminUserId]
    );
  }

  // Phase 8: Notification template & school notice
  await pool.query(
    `INSERT INTO notification_templates (school_id, code, name, channel, subject, body)
     VALUES ($1, 'FEE_REMINDER', 'Monthly Fee Reminder', 'in_app', 'Fee Due Reminder', 'Dear Parent, kindly clear pending school fees before the 10th.')
     ON CONFLICT (school_id, code) DO NOTHING`,
    [schoolId]
  );

  const noticeCheck = await pool.query('SELECT 1 FROM school_notices WHERE school_id = $1 LIMIT 1', [schoolId]);
  if (!noticeCheck.rows[0]) {
    await pool.query(
      `INSERT INTO school_notices (school_id, title, body, category, target_scope, channels, created_by)
       VALUES ($1, 'Annual Sports & Science Day', 'All students and parents are invited this Saturday at 9:00 AM.', 'circular', 'all', '{in_app}', $2)`,
      [schoolId, adminUserId]
    );
  }

  // Phase 10: Library & Inventory samples
  const bookCheck = await pool.query('SELECT 1 FROM library_books WHERE school_id = $1 LIMIT 1', [schoolId]);
  if (!bookCheck.rows[0]) {
    await pool.query(
      `INSERT INTO library_books (school_id, isbn, title, author, category, shelf_code, total_copies, available_copies)
       VALUES ($1, '978-8174506368', 'NCERT Mathematics Class 8', 'NCERT', 'Academic', 'A-12', 12, 12)`,
      [schoolId]
    );
  }

  await pool.query(
    `INSERT INTO inventory_items (school_id, sku, name, category, unit, quantity, reorder_level, unit_cost_paise, location)
     VALUES ($1, 'LAB-MIC-01', 'Compound Microscope', 'Science Lab', 'units', 15, 4, 450000, 'Bio Lab 1')
     ON CONFLICT (school_id, sku) DO NOTHING`,
    [schoolId]
  );

  // Phase 11: CMS Text Page sample
  await pool.query(
    `INSERT INTO school_cms_pages (school_id, slug, title, content, is_published, sort_order, updated_by)
     VALUES ($1, 'admissions-guide', 'Admissions Guidelines 2026-27', 'Admissions open for Nursery to Class 10. Bring birth certificate and previous report card.', TRUE, 1, $2)
     ON CONFLICT (school_id, slug) DO NOTHING`,
    [schoolId, adminUserId]
  );

  // Ensure CHH-DEMO school has ERP modules unlocked in school_module_overrides
  for (const modCode of ['leaves', 'analytics', 'salary_slips', 'library', 'inventory', 'custom_website']) {
    await pool.query(
      `INSERT INTO school_module_overrides (school_id, module_code, is_enabled, reason)
       VALUES ($1, $2, TRUE, 'Demo School ERP full access')
       ON CONFLICT (school_id, module_code) DO UPDATE SET is_enabled = TRUE`,
      [schoolId, modCode]
    );
  }

  console.log(`Seeded School Admin ERP data cleanly for school #${schoolId} (CHH-DEMO).`);
  await pool.end();
};

seedAdminErp().catch(async (err) => {
  console.error('Seed ERP error:', err.message);
  await pool.end();
  process.exit(1);
});
