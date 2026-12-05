import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { pool } from '../src/config/db.js';

describe('Class Tests: Partial Uniqueness & Score Constraints', () => {
  it(
    'enforces case/space-trimmed class uniqueness, allows cross-section same title, absent/null marks rules, and unique student score inside rolled-back tx',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const s = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp ClassTest School', 'TMP-CT-1') RETURNING id`
        );
        const schoolId = s.rows[0].id;

        const ay = await client.query(
          `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
           VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE) RETURNING id`,
          [schoolId]
        );
        const academicYearId = ay.rows[0].id;

        const cls = await client.query(
          `INSERT INTO classes (school_id, name, display_order) VALUES ($1, 'Class 6', 6) RETURNING id`,
          [schoolId]
        );
        const classId = cls.rows[0].id;

        const secA = await client.query(
          `INSERT INTO sections (school_id, class_id, name) VALUES ($1, $2, 'A') RETURNING id`,
          [schoolId, classId]
        );
        const secB = await client.query(
          `INSERT INTO sections (school_id, class_id, name) VALUES ($1, $2, 'B') RETURNING id`,
          [schoolId, classId]
        );
        const sectionAId = secA.rows[0].id;
        const sectionBId = secB.rows[0].id;

        const sub = await client.query(
          `INSERT INTO subjects (school_id, name, code) VALUES ($1, 'Mathematics', 'MATH') RETURNING id`,
          [schoolId]
        );
        const subjectId = sub.rows[0].id;

        const uTeacher = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp CT Teacher', '+919000000201') RETURNING id`
        );
        const userId = uTeacher.rows[0].id;

        const teacher = await client.query(
          `INSERT INTO teachers (school_id, user_id, employee_code)
           VALUES ($1, $2, 'TMP-CT-T1') RETURNING id`,
          [schoolId, userId]
        );
        const teacherId = teacher.rows[0].id;

        const stu = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender)
           VALUES ($1, 'TMP-CT-S1', 'Tmp CT Student', '2014-05-10', 'female') RETURNING id`,
          [schoolId]
        );
        const studentId = stu.rows[0].id;

        const enr = await client.query(
          `INSERT INTO enrollments (school_id, student_id, academic_year_id, class_id, section_id, roll_number)
           VALUES ($1, $2, $3, $4, $5, 1) RETURNING id`,
          [schoolId, studentId, academicYearId, classId, sectionAId]
        );
        const enrollmentId = enr.rows[0].id;

        // 1. Duplicate whole-class test (section_id IS NULL) with different case & outer spaces rejected (23505)
        const wholeClassTest = await client.query(
          `INSERT INTO class_tests (
             school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
             title, test_date, max_marks
           ) VALUES ($1, $2, $3, NULL, $4, $5, 'Unit Quiz 1', '2026-12-10', 20.00)
           RETURNING id`,
          [schoolId, academicYearId, classId, subjectId, teacherId]
        );
        const wholeTestId = wholeClassTest.rows[0].id;

        await client.query('SAVEPOINT sp_dup_whole_class');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO class_tests (
                 school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
                 title, test_date, max_marks
               ) VALUES ($1, $2, $3, NULL, $4, $5, '  unit quiz 1  ', '2026-12-10', 20.00)`,
              [schoolId, academicYearId, classId, subjectId, teacherId]
            ),
          { code: '23505' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_whole_class');

        // 2. Same title allowed across different sections (Section A and Section B)
        const testSecA = await client.query(
          `INSERT INTO class_tests (
             school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
             title, test_date, max_marks
           ) VALUES ($1, $2, $3, $4, $5, $6, 'Chapter 3 Quiz', '2026-12-11', 15.00)
           RETURNING id`,
          [schoolId, academicYearId, classId, sectionAId, subjectId, teacherId]
        );
        const testSecB = await client.query(
          `INSERT INTO class_tests (
             school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
             title, test_date, max_marks
           ) VALUES ($1, $2, $3, $4, $5, $6, 'Chapter 3 Quiz', '2026-12-11', 15.00)
           RETURNING id`,
          [schoolId, academicYearId, classId, sectionBId, subjectId, teacherId]
        );
        assert.ok(testSecA.rows[0].id);
        assert.ok(testSecB.rows[0].id);

        // 3a. is_absent = TRUE with marks_obtained NOT NULL rejected (23514)
        await client.query('SAVEPOINT sp_absent_with_marks');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO class_test_scores (
                 school_id, class_test_id, enrollment_id, student_id, marks_obtained, is_absent, graded_by
               ) VALUES ($1, $2, $3, $4, 5.00, TRUE, $5)`,
              [schoolId, wholeTestId, enrollmentId, studentId, userId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_absent_with_marks');

        // 3b. is_absent = FALSE with marks_obtained NULL rejected (23514)
        await client.query('SAVEPOINT sp_present_null_marks');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO class_test_scores (
                 school_id, class_test_id, enrollment_id, student_id, marks_obtained, is_absent, graded_by
               ) VALUES ($1, $2, $3, $4, NULL, FALSE, $5)`,
              [schoolId, wholeTestId, enrollmentId, studentId, userId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_present_null_marks');

        // 4. Same student second score for same class_test_id rejected (23505)
        await client.query(
          `INSERT INTO class_test_scores (
             school_id, class_test_id, enrollment_id, student_id, marks_obtained, is_absent, graded_by
           ) VALUES ($1, $2, $3, $4, 18.50, FALSE, $5)`,
          [schoolId, wholeTestId, enrollmentId, studentId, userId]
        );

        await client.query('SAVEPOINT sp_dup_student_score');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO class_test_scores (
                 school_id, class_test_id, enrollment_id, student_id, marks_obtained, is_absent, graded_by
               ) VALUES ($1, $2, $3, $4, 19.00, FALSE, $5)`,
              [schoolId, wholeTestId, enrollmentId, studentId, userId]
            ),
          { code: '23505' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_student_score');
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});
