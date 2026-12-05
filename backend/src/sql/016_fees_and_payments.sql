-- Phase 4: Fees & Razorpay Payments (all monetary amounts stored in integer paise)
CREATE TABLE fee_structures (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  academic_year_id INT NOT NULL REFERENCES academic_years(id),
  class_id INT NOT NULL REFERENCES classes(id),
  name VARCHAR(100) NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  frequency VARCHAR(20) NOT NULL
    CHECK (frequency IN ('one_time', 'monthly', 'quarterly', 'annual')),
  due_day INT CHECK (due_day BETWEEN 1 AND 28),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, class_id, name)
);

CREATE TABLE student_fees (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  student_id INT NOT NULL REFERENCES students(id),
  enrollment_id INT NOT NULL REFERENCES enrollments(id),
  fee_structure_id INT NOT NULL REFERENCES fee_structures(id),
  period_label VARCHAR(40) NOT NULL,
  base_amount_paise BIGINT NOT NULL CHECK (base_amount_paise > 0),
  discount_paise BIGINT NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  late_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (late_fee_paise >= 0),
  paid_paise BIGINT NOT NULL DEFAULT 0 CHECK (paid_paise >= 0),
  due_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'partial', 'paid', 'waived', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (enrollment_id, fee_structure_id, period_label),
  CHECK (discount_paise <= base_amount_paise),
  CHECK (paid_paise <= base_amount_paise - discount_paise + late_fee_paise)
);

CREATE INDEX idx_student_fees_student_status
  ON student_fees (school_id, student_id, status);

CREATE TABLE payments (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  student_id INT NOT NULL REFERENCES students(id),
  student_fee_id BIGINT NOT NULL REFERENCES student_fees(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  payment_mode VARCHAR(20) NOT NULL
    CHECK (payment_mode IN ('upi', 'card', 'netbanking', 'emi', 'cash', 'razorpay')),
  provider VARCHAR(20) NOT NULL DEFAULT 'razorpay'
    CHECK (provider IN ('razorpay', 'offline')),
  idempotency_key VARCHAR(100) NOT NULL,
  razorpay_order_id VARCHAR(100) UNIQUE,
  razorpay_payment_id VARCHAR(100) UNIQUE,
  razorpay_signature TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'captured', 'failed', 'refunded')),
  collected_by INT REFERENCES users(id),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, idempotency_key)
);

CREATE INDEX idx_payments_fee_status
  ON payments (student_fee_id, status);

CREATE TABLE receipts (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  payment_id BIGINT NOT NULL UNIQUE REFERENCES payments(id),
  student_id INT NOT NULL REFERENCES students(id),
  receipt_number VARCHAR(40) NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  parent_phone VARCHAR(20),
  notification_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (notification_status IN ('pending', 'sent', 'failed', 'skipped')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, receipt_number)
);
