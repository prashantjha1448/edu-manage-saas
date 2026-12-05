-- Immutable audit trail for transfers, onboarding approvals, and sensitive data access
CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  school_id INT REFERENCES schools(id),
  actor_user_id INT REFERENCES users(id),
  entity_type VARCHAR(50) NOT NULL,
  entity_id INT NOT NULL,
  action VARCHAR(60) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(45),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_entity
  ON audit_logs (entity_type, entity_id, created_at DESC);

CREATE INDEX idx_audit_logs_school_action
  ON audit_logs (school_id, action, created_at DESC);
