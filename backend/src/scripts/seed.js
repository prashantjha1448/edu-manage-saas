import 'dotenv/config';
import { pathToFileURL } from 'url';
import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';

export const DEMO_SCHOOL = {
  name: 'CHH Public School (Demo)',
  code: 'CHH-DEMO',
  email: 'info@chhdemo.edu.in',
  phone: '+919111111100',
};

export const getDemoAccounts = () => [
  {
    key: 'admin',
    name: 'Demo Principal',
    email: 'admin@chhdemo.edu.in',
    phone: '+919111111101',
    roles: ['admin'],
  },
  {
    key: 'teacher',
    name: 'Demo Teacher',
    email: 'teacher@chhdemo.edu.in',
    phone: '+919111111102',
    roles: ['teacher'],
    employeeCode: 'TCH-DEMO-01',
    qualification: 'M.Sc',
    specialization: 'Mathematics',
  },
  {
    key: 'student',
    name: 'Aarav Demo Student',
    email: 'student@chhdemo.edu.in',
    phone: '+919111111103',
    roles: ['student'],
    scholarNumber: 'SCH-DEMO-01',
    dob: '2012-05-14',
    gender: 'male',
  },
  {
    key: 'parent',
    name: 'Rajesh Demo Parent',
    email: 'parent@chhdemo.edu.in',
    phone: '+919111111104',
    roles: ['parent'],
    occupation: 'Engineer',
    relationship: 'father',
  },
  {
    key: 'teacher_parent',
    name: 'Meera Dual TeacherParent',
    email: 'dual@chhdemo.edu.in',
    phone: '+919111111105',
    roles: ['teacher', 'parent'],
    employeeCode: 'TCH-DEMO-02',
    qualification: 'M.A',
    specialization: 'Science',
    occupation: 'Teacher',
    relationship: 'mother',
  },
  {
    key: 'guard',
    name: 'Ramesh Demo Guard',
    email: 'guard@chhdemo.edu.in',
    phone: '+919111111106',
    roles: ['guard'],
    staffType: 'guard',
    employeeCode: 'GRD-DEMO-01',
  },
  {
    key: 'driver',
    name: 'Suresh Demo Driver',
    email: 'driver@chhdemo.edu.in',
    phone: '+919111111107',
    roles: ['driver'],
    staffType: 'driver',
    employeeCode: 'DRV-DEMO-01',
    licenseNumber: 'DL-DEMO-2026-01',
  },
];

const upsertUser = async (client, account, passwordHash) => {
  const existing = await client.query(
    'SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1',
    [account.email.toLowerCase()]
  );
  if (existing.rows[0]) {
    const id = existing.rows[0].id;
    await client.query(
      `UPDATE users
       SET name = $2, phone = $3, password_hash = $4, is_active = TRUE
       WHERE id = $1`,
      [id, account.name, account.phone, passwordHash]
    );
    return id;
  }

  const inserted = await client.query(
    `INSERT INTO users (name, email, phone, password_hash, is_active)
     VALUES ($1, $2, $3, $4, TRUE)
     RETURNING id`,
    [account.name, account.email.toLowerCase(), account.phone, passwordHash]
  );
  return inserted.rows[0].id;
};

export const runSeed = async ({
  env = process.env,
  db = pool,
} = {}) => {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run demo seed script in production');
  }

  const demoPassword = env.DEMO_SEED_PASSWORD || 'DemoPass@123';
  const passwordHash = await bcrypt.hash(demoPassword, 10);
  const accounts = getDemoAccounts();
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    // 1. Demo school
    const schoolRes = await client.query(
      `INSERT INTO schools (name, code, email, phone)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (code) DO UPDATE
         SET name = EXCLUDED.name, email = EXCLUDED.email, phone = EXCLUDED.phone
       RETURNING id`,
      [DEMO_SCHOOL.name, DEMO_SCHOOL.code, DEMO_SCHOOL.email, DEMO_SCHOOL.phone]
    );
    const schoolId = schoolRes.rows[0].id;

    // 2. Academic year, classes, sections, subjects
    await client.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
       VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE)
       ON CONFLICT (school_id, name) DO NOTHING`,
      [schoolId]
    );
    const ayRes = await client.query(
      `SELECT id FROM academic_years WHERE school_id = $1 AND name = '2026-27'`,
      [schoolId]
    );
    const academicYearId = ayRes.rows[0].id;

    const classDefs = [
      { name: 'Class 4', order: 4, allowLogin: false },
      { name: 'Class 5', order: 5, allowLogin: true },
      { name: 'Class 8', order: 8, allowLogin: true },
    ];
    const classIds = {};
    for (const c of classDefs) {
      const cRes = await client.query(
        `INSERT INTO classes (school_id, name, display_order, allow_student_login)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (school_id, name) DO UPDATE
           SET allow_student_login = EXCLUDED.allow_student_login
         RETURNING id`,
        [schoolId, c.name, c.order, c.allowLogin]
      );
      classIds[c.name] = cRes.rows[0].id;
    }

    const sec8ARes = await client.query(
      `INSERT INTO sections (school_id, class_id, name, capacity)
       VALUES ($1, $2, 'A', 40)
       ON CONFLICT (class_id, name) DO UPDATE SET capacity = EXCLUDED.capacity
       RETURNING id`,
      [schoolId, classIds['Class 8']]
    );
    const sec5ARes = await client.query(
      `INSERT INTO sections (school_id, class_id, name, capacity)
       VALUES ($1, $2, 'A', 40)
       ON CONFLICT (class_id, name) DO UPDATE SET capacity = EXCLUDED.capacity
       RETURNING id`,
      [schoolId, classIds['Class 5']]
    );

    for (const [subName, subCode] of [
      ['Mathematics', 'MATH'],
      ['Science', 'SCI'],
    ]) {
      await client.query(
        `INSERT INTO subjects (school_id, name, code)
         VALUES ($1, $2, $3)
         ON CONFLICT (school_id, name) DO NOTHING`,
        [schoolId, subName, subCode]
      );
    }

    // 3. Upsert users & user_school_roles
    const userIds = {};
    for (const acc of accounts) {
      const userId = await upsertUser(client, acc, passwordHash);
      userIds[acc.key] = userId;
      for (const role of acc.roles) {
        await client.query(
          `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
           VALUES ($1, $2, $3, TRUE)
           ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
          [userId, schoolId, role]
        );
      }
    }

    // 4. Teacher profiles (teacher & dual teacher_parent)
    for (const key of ['teacher', 'teacher_parent']) {
      const acc = accounts.find((a) => a.key === key);
      await client.query(
        `INSERT INTO teachers (school_id, user_id, employee_code, qualification, specialization, status)
         VALUES ($1, $2, $3, $4, $5, 'active')
         ON CONFLICT (school_id, user_id) DO UPDATE
           SET employee_code = EXCLUDED.employee_code, status = 'active'`,
        [schoolId, userIds[key], acc.employeeCode, acc.qualification, acc.specialization]
      );
    }

    // 5. Staff profiles (guard & driver)
    const staffIds = {};
    for (const key of ['guard', 'driver']) {
      const acc = accounts.find((a) => a.key === key);
      const stRes = await client.query(
        `INSERT INTO staff (school_id, user_id, full_name, staff_type, employee_code, phone, license_number, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')
         ON CONFLICT (school_id, user_id) DO UPDATE
           SET full_name = EXCLUDED.full_name, staff_type = EXCLUDED.staff_type, status = 'active'
         RETURNING id`,
        [
          schoolId,
          userIds[key],
          acc.name,
          acc.staffType,
          acc.employeeCode,
          acc.phone,
          acc.licenseNumber || null,
        ]
      );
      staffIds[key] = stRes.rows[0].id;
    }

    // 6. Bus route & stop assigned to driver
    const routeRes = await client.query(
      `INSERT INTO bus_routes (school_id, route_name, route_code, vehicle_number, driver_staff_id, capacity)
       VALUES ($1, 'City Center Route', 'R-01', 'UP32-CHH-0001', $2, 35)
       ON CONFLICT (school_id, route_code) DO UPDATE
         SET driver_staff_id = EXCLUDED.driver_staff_id
       RETURNING id`,
      [schoolId, staffIds.driver]
    );
    await client.query(
      `INSERT INTO bus_stops (school_id, route_id, stop_name, stop_order, pickup_time, drop_time, monthly_fee_paise)
       VALUES ($1, $2, 'Main Chowk', 1, '07:30', '14:15', 150000)
       ON CONFLICT (route_id, stop_order) DO NOTHING`,
      [schoolId, routeRes.rows[0].id]
    );

    // 7. Students (student #1 linked to student login + parent, student #2 linked to dual teacher_parent)
    const stuAcc = accounts.find((a) => a.key === 'student');
    const stu1Res = await client.query(
      `INSERT INTO students (school_id, user_id, scholar_number, full_name, dob, gender, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'active')
       ON CONFLICT (school_id, scholar_number) DO UPDATE
         SET user_id = EXCLUDED.user_id, full_name = EXCLUDED.full_name, status = 'active'
       RETURNING id`,
      [schoolId, userIds.student, stuAcc.scholarNumber, stuAcc.name, stuAcc.dob, stuAcc.gender]
    );
    const stu2Res = await client.query(
      `INSERT INTO students (school_id, user_id, scholar_number, full_name, dob, gender, status)
       VALUES ($1, NULL, 'SCH-DEMO-02', 'Ananya Demo Child', '2015-09-20', 'female', 'active')
       ON CONFLICT (school_id, scholar_number) DO UPDATE
         SET full_name = EXCLUDED.full_name, status = 'active'
       RETURNING id`,
      [schoolId]
    );
    const stu1Id = stu1Res.rows[0].id;
    const stu2Id = stu2Res.rows[0].id;

    await client.query(
      `INSERT INTO enrollments (school_id, student_id, academic_year_id, class_id, section_id, roll_number, status)
       VALUES
         ($1, $2, $3, $4, $5, 1, 'active'),
         ($1, $6, $3, $7, $8, 1, 'active')
       ON CONFLICT (student_id, academic_year_id) DO NOTHING`,
      [
        schoolId,
        stu1Id,
        academicYearId,
        classIds['Class 8'],
        sec8ARes.rows[0].id,
        stu2Id,
        classIds['Class 5'],
        sec5ARes.rows[0].id,
      ]
    );

    // 8. Parents + parent_student_relationships
    const parentLinks = [
      { key: 'parent', studentId: stu1Id },
      { key: 'teacher_parent', studentId: stu2Id },
    ];
    for (const link of parentLinks) {
      const acc = accounts.find((a) => a.key === link.key);
      const pRes = await client.query(
        `INSERT INTO parents (user_id, occupation, address)
         VALUES ($1, $2, 'Demo Nagar, Lucknow')
         ON CONFLICT (user_id) DO UPDATE SET occupation = EXCLUDED.occupation
         RETURNING id`,
        [userIds[link.key], acc.occupation]
      );
      await client.query(
        `INSERT INTO parent_student_relationships (parent_id, student_id, relationship, is_primary_contact, can_pickup)
         VALUES ($1, $2, $3, TRUE, TRUE)
         ON CONFLICT (parent_id, student_id) DO NOTHING`,
        [pRes.rows[0].id, link.studentId, acc.relationship]
      );
    }

    await client.query('COMMIT');
    console.log(
      `Seeded demo school ${DEMO_SCHOOL.code} (id=${schoolId}) with ${accounts.length} demo accounts.`
    );
    return { schoolId, academicYearId, accountCount: accounts.length };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  runSeed()
    .then(async () => {
      await pool.end();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err.message);
      await pool.end();
      process.exit(1);
    });
}
