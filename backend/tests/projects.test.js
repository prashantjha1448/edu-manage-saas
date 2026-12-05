import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { pool } from '../src/config/db.js';

describe('Projects & Project Submissions: Scope Uniqueness, Content, Grading & Dates', () => {
  it(
    'enforces all 7 constraints inside a single rolled-back transaction',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const s = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp Project School', 'TMP-PRJ-1') RETURNING id`
        );
        const schoolId = s.rows[0].id;

        const ay = await client.query(
          `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
           VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE) RETURNING id`,
          [schoolId]
        );
        const academicYearId = ay.rows[0].id;

        const cls = await client.query(
          `INSERT INTO classes (school_id, name, display_order) VALUES ($1, 'Class 8', 8) RETURNING id`,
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
          `INSERT INTO subjects (school_id, name, code) VALUES ($1, 'Physics', 'PHY') RETURNING id`,
          [schoolId]
        );
        const subjectId = sub.rows[0].id;

        const uTeacher = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Prj Teacher', '+919000000401') RETURNING id`
        );
        const uStu1 = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Prj Student 1', '+919000000402') RETURNING id`
        );
        const uStu2 = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Prj Student 2', '+919000000403') RETURNING id`
        );

        const teacher = await client.query(
          `INSERT INTO teachers (school_id, user_id, employee_code)
           VALUES ($1, $2, 'TMP-PRJ-T1') RETURNING id`,
          [schoolId, uTeacher.rows[0].id]
        );
        const stu1 = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender)
           VALUES ($1, 'TMP-PRJ-S1', 'Prj Student One', '2012-03-11', 'female') RETURNING id`,
          [schoolId]
        );
        const stu2 = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender)
           VALUES ($1, 'TMP-PRJ-S2', 'Prj Student Two', '2012-04-12', 'male') RETURNING id`,
          [schoolId]
        );

        const teacherId = teacher.rows[0].id;
        const stu1Id = stu1.rows[0].id;
        const stu2Id = stu2.rows[0].id;
        const stu1UserId = uStu1.rows[0].id;
        const stu2UserId = uStu2.rows[0].id;

        // 1. Duplicate project in same class, section, subject, title (case/spaces ignored) rejected (23505),
        //    while same title in Section B is allowed
        const projA = await client.query(
          `INSERT INTO projects (
             school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
             title, description, start_date, due_date, max_marks
           ) VALUES (
             $1, $2, $3, $4, $5, $6,
             'Solar System Model', 'Working 3D model', '2026-12-10', '2026-12-25', 50.00
           ) RETURNING id`,
          [schoolId, academicYearId, classId, sectionAId, subjectId, teacherId]
        );
        const projAId = projA.rows[0].id;

        await client.query('SAVEPOINT sp_dup_project');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO projects (
                 school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
                 title, description, start_date, due_date, max_marks
               ) VALUES (
                 $1, $2, $3, $4, $5, $6,
                 '  solar system model  ', 'Duplicate title', '2026-12-10', '2026-12-25', 50.00
               )`,
              [schoolId, academicYearId, classId, sectionAId, subjectId, teacherId]
            ),
          { code: '23505' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_project');

        const projB = await client.query(
          `INSERT INTO projects (
             school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
             title, description, start_date, due_date, max_marks
           ) VALUES (
             $1, $2, $3, $4, $5, $6,
             'Solar System Model', 'Section B working 3D model', '2026-12-10', '2026-12-25', 50.00
           ) RETURNING id`,
          [schoolId, academicYearId, classId, sectionBId, subjectId, teacherId]
        );
        assert.ok(projB.rows[0].id);

        // 2. due_date < start_date rejected (23514)
        await client.query('SAVEPOINT sp_bad_dates');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO projects (
                 school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
                 title, description, start_date, due_date
               ) VALUES (
                 $1, $2, $3, $4, $5, $6,
                 'Bad Dates Project', 'Due before start', '2026-12-20', '2026-12-15'
               )`,
              [schoolId, academicYearId, classId, sectionAId, subjectId, teacherId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_bad_dates');

        // 3. max_marks = 0 rejected (23514)
        await client.query('SAVEPOINT sp_zero_max_marks');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO projects (
                 school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
                 title, description, start_date, due_date, max_marks
               ) VALUES (
                 $1, $2, $3, $4, $5, $6,
                 'Zero Max Marks Project', 'Invalid marks', '2026-12-10', '2026-12-20', 0
               )`,
              [schoolId, academicYearId, classId, sectionAId, subjectId, teacherId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_zero_max_marks');

        // 5. All three content fields blank/NULL rejected (23514),
        //    but ONLY external_url non-empty is allowed
        await client.query('SAVEPOINT sp_empty_sub_content');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO project_submissions (
                 school_id, project_id, student_id, submitted_by_user_id,
                 submission_text, attachment_url, attachment_public_id, external_url
               ) VALUES ($1, $2, $3, $4, '  ', NULL, NULL, '   ')`,
              [schoolId, projAId, stu2Id, stu2UserId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_empty_sub_content');

        const extOnlySub = await client.query(
          `INSERT INTO project_submissions (
             school_id, project_id, student_id, submitted_by_user_id, external_url
           ) VALUES ($1, $2, $3, $4, 'https://github.com/demo/solar-system-3d')
           RETURNING id`,
          [schoolId, projAId, stu2Id, stu2UserId]
        );
        assert.ok(extOnlySub.rows[0].id);

        // 6. attachment_public_id without attachment_url rejected (23514)
        await client.query('SAVEPOINT sp_public_id_without_url');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO project_submissions (
                 school_id, project_id, student_id, submitted_by_user_id,
                 submission_text, attachment_url, attachment_public_id
               ) VALUES ($1, $2, $3, $4, 'See attachment', NULL, 'schools/1/projects/p1')`,
              [schoolId, projAId, stu1Id, stu1UserId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_public_id_without_url');

        // 7. status='graded' with graded_by NULL rejected (23514)
        await client.query('SAVEPOINT sp_graded_no_by');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO project_submissions (
                 school_id, project_id, student_id, submitted_by_user_id,
                 submission_text, status, graded_by, graded_at
               ) VALUES ($1, $2, $3, $4, 'Model writeup', 'graded', NULL, NOW())`,
              [schoolId, projAId, stu1Id, stu1UserId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_graded_no_by');

        // 4. First valid submission for stu1 succeeds; second submission for same project+student rejected (23505)
        await client.query(
          `INSERT INTO project_submissions (
             school_id, project_id, student_id, submitted_by_user_id, submission_text
           ) VALUES ($1, $2, $3, $4, 'Initial model report')`,
          [schoolId, projAId, stu1Id, stu1UserId]
        );

        await client.query('SAVEPOINT sp_dup_student_sub');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO project_submissions (
                 school_id, project_id, student_id, submitted_by_user_id, submission_text
               ) VALUES ($1, $2, $3, $4, 'Second attempt')`,
              [schoolId, projAId, stu1Id, stu1UserId]
            ),
          { code: '23505' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_student_sub');
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});
