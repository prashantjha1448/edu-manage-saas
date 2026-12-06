import { pool } from '../../config/db.js';

export const findMySalarySlipsFromDb = async ({ userId, schoolId }, db = pool) => {
  const [{ rows: tRows }, { rows: sRows }] = await Promise.all([
    db.query(
      `SELECT id FROM teachers WHERE user_id = $1 AND school_id = $2 AND status = 'active' LIMIT 1`,
      [userId, schoolId]
    ),
    db.query(
      `SELECT id FROM staff WHERE user_id = $1 AND school_id = $2 AND status = 'active' LIMIT 1`,
      [userId, schoolId]
    ),
  ]);

  const teacherId = tRows[0]?.id ?? null;
  const staffId = sRows[0]?.id ?? null;
  if (!teacherId && !staffId) return [];

  const { rows } = await db.query(
    `SELECT id, school_id, teacher_id, staff_id, slip_number, salary_year, salary_month,
            basic_paise, allowances_paise, deductions_paise, net_paise, breakdown,
            status, payment_mode, payment_reference, paid_at, notes, created_at
     FROM salary_slips
     WHERE school_id = $1
       AND status <> 'cancelled'
       AND (
         ($2::int IS NOT NULL AND teacher_id = $2)
         OR ($3::int IS NOT NULL AND staff_id = $3)
       )
     ORDER BY salary_year DESC, salary_month DESC, id DESC
     LIMIT 36`,
    [schoolId, teacherId, staffId]
  );
  return rows;
};
