import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { pool } from '../src/config/db.js';

describe('Homework Submissions: Single-Submit, Attachment Pair, Grading & max_marks', () => {
  it(
    'enforces max_marks > 0/NULL, non-empty content, paired Cloudinary fields, graded metadata, and 1 submission per student inside rolled-back tx',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const s = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp HW School', 'TMP-HW-1') RETURNING id`
        );
        const schoolId = s.rows[0].id;

        const ay = await client.query(
          `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
           VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE) RETURNING id`,
          [schoolId]
        );
        const academicYearId = ay.rows[0].id;

        const cls = await client.query(
          `INSERT INTO classes (school_id, name, display_order) VALUES ($1, 'Class 7', 7) RETURNING id`,
          [schoolId]
        );
        const classId = cls.rows[0].id;

        const sub = await client.query(
          `INSERT INTO subjects (school_id, name, code) VALUES ($1, 'Science', 'SCI') RETURNING id`,
          [schoolId]
        );
        const subjectId = sub.rows[0].id;

        const uTeacher = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp HW Teacher', '+919000000301') RETURNING id`
        );
        const uStudent = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp HW StudentUser', '+919000000302') RETURNING id`
        );

        const teacher = await client.query(
          `INSERT INTO teachers (school_id, user_id, employee_code)
           VALUES ($1, $2, 'TMP-HW-T1') RETURNING id`,
          [schoolId, uTeacher.rows[0].id]
        );
        const stu = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender)
           VALUES ($1, 'TMP-HW-S1', 'Tmp HW Student', '2013-08-15', 'male') RETURNING id`,
          [schoolId]
        );

        const teacherId = teacher.rows[0].id;
        const teacherUserId = uTeacher.rows[0].id;
        const studentId = stu.rows[0].id;
        const studentUserId = uStudent.rows[0].id;

        // 4. homework.max_marks = 0 rejected (23514), while max_marks = NULL allowed
        await client.query('SAVEPOINT sp_hw_zero_marks');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO homework (
                 school_id, academic_year_id, class_id, subject_id, teacher_id,
                 title, description, due_date, max_marks
               ) VALUES ($1, $2, $3, $4, $5, 'Invalid HW', 'Max marks zero test', '2026-12-20', 0)`,
              [schoolId, academicYearId, classId, subjectId, teacherId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_hw_zero_marks');

        const hwNull = await client.query(
          `INSERT INTO homework (
             school_id, academic_year_id, class_id, subject_id, teacher_id,
             title, description, due_date, max_marks
           ) VALUES ($1, $2, $3, $4, $5, 'Nullable Marks HW', 'No numeric marks', '2026-12-20', NULL)
           RETURNING id, max_marks`,
          [schoolId, academicYearId, classId, subjectId, teacherId]
        );
        assert.equal(hwNull.rows[0].max_marks, null);
        const homeworkId = hwNull.rows[0].id;

        // 2. Empty submission (both text and attachment blank/NULL) rejected (23514)
        await client.query('SAVEPOINT sp_empty_sub');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO homework_submissions (
                 school_id, homework_id, student_id, submitted_by_user_id,
                 submission_text, attachment_url, attachment_public_id
               ) VALUES ($1, $2, $3, $4, '   ', NULL, NULL)`,
              [schoolId, homeworkId, studentId, studentUserId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_empty_sub');

        // Bonus: attachment_url without attachment_public_id rejected (23514)
        await client.query('SAVEPOINT sp_unpaired_attachment');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO homework_submissions (
                 school_id, homework_id, student_id, submitted_by_user_id,
                 attachment_url, attachment_public_id
               ) VALUES ($1, $2, $3, $4, 'https://res.cloudinary.com/demo/image/upload/hw.pdf', NULL)`,
              [schoolId, homeworkId, studentId, studentUserId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_unpaired_attachment');

        // 3. status='graded' with graded_by NULL rejected (23514)
        await client.query('SAVEPOINT sp_graded_no_by');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO homework_submissions (
                 school_id, homework_id, student_id, submitted_by_user_id,
                 submission_text, status, graded_by, graded_at
               ) VALUES ($1, $2, $3, $4, 'Completed all Qs', 'graded', NULL, NOW())`,
              [schoolId, homeworkId, studentId, studentUserId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_graded_no_by');

        // 1. First valid submission succeeds; second submission for same homework+student rejected (23505)
        await client.query(
          `INSERT INTO homework_submissions (
             school_id, homework_id, student_id, submitted_by_user_id,
             submission_text, attachment_url, attachment_public_id,
             status, graded_by, graded_at
           ) VALUES (
             $1, $2, $3, $4,
             'Submitted PDF solution',
             'https://res.cloudinary.com/demo/raw/upload/v1/hw_1.pdf',
             'schools/1/homework/hw_1',
             'graded', $5, NOW()
           )`,
          [schoolId, homeworkId, studentId, studentUserId, teacherUserId]
        );

        await client.query('SAVEPOINT sp_dup_submission');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO homework_submissions (
                 school_id, homework_id, student_id, submitted_by_user_id, submission_text
               ) VALUES ($1, $2, $3, $4, 'Duplicate attempt')`,
              [schoolId, homeworkId, studentId, studentUserId]
            ),
          { code: '23505' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_submission');
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});
