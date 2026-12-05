-- A2 Milestone 2: Teacher & Staff monthly salary slips (amounts in integer paise)
CREATE TABLE salary_slips (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  teacher_id INT REFERENCES teachers(id) ON DELETE RESTRICT,
  staff_id INT REFERENCES staff(id) ON DELETE RESTRICT,
  slip_number VARCHAR(40) NOT NULL,
  salary_year INT NOT NULL CHECK (salary_year BETWEEN 2000 AND 2100),
  salary_month SMALLINT NOT NULL CHECK (salary_month BETWEEN 1 AND 12),
  basic_paise BIGINT NOT NULL CHECK (basic_paise >= 0),
  allowances_paise BIGINT NOT NULL DEFAULT 0 CHECK (allowances_paise >= 0),
  deductions_paise BIGINT NOT NULL DEFAULT 0 CHECK (deductions_paise >= 0),
  net_paise BIGINT NOT NULL CHECK (net_paise >= 0),
  breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'issued', 'paid', 'cancelled')),
  payment_mode VARCHAR(20)
    CHECK (payment_mode IN ('bank_transfer', 'upi', 'cheque', 'cash')),
  payment_reference VARCHAR(100),
  paid_at TIMESTAMPTZ,
  generated_by INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, slip_number),
  CHECK ((teacher_id IS NOT NULL)::int + (staff_id IS NOT NULL)::int = 1),
  CHECK (net_paise = basic_paise + allowances_paise - deductions_paise),
  CHECK (
    status <> 'paid'
    OR (
      paid_at IS NOT NULL
      AND payment_mode IS NOT NULL
      AND payment_reference IS NOT NULL
      AND length(btrim(payment_reference)) > 0
    )
  )
);

CREATE UNIQUE INDEX uq_salary_slips_teacher_period
  ON salary_slips (school_id, teacher_id, salary_year, salary_month)
  WHERE teacher_id IS NOT NULL AND status <> 'cancelled';

CREATE UNIQUE INDEX uq_salary_slips_staff_period
  ON salary_slips (school_id, staff_id, salary_year, salary_month)
  WHERE staff_id IS NOT NULL AND status <> 'cancelled';

CREATE INDEX idx_salary_slips_school_period
  ON salary_slips (school_id, salary_year DESC, salary_month DESC, status);
