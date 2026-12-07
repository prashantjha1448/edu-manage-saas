import { pool } from '../../config/db.js';

const inferSeverity = (action = '') => {
  const a = String(action || '').toLowerCase();
  if (/suspend|force_logout|revoke|delete|refund|reject|lock|security|critical/.test(a)) {
    return a.includes('suspend') || a.includes('critical') ? 'critical' : 'warning';
  }
  return 'info';
};

export const recordAuditLog = async (
  {
    schoolId = null,
    actorUserId = null,
    entityType,
    entityId,
    action,
    severity = null,
    summary = null,
    metadata = {},
    ipAddress = null,
  },
  client = pool
) => {
  const resolvedSeverity = ['info', 'warning', 'critical'].includes(severity)
    ? severity
    : inferSeverity(action);
  const resolvedSummary =
    summary || `${action} on ${entityType} #${entityId}`;

  await client.query(
    `INSERT INTO audit_logs (
       school_id, actor_user_id, entity_type, entity_id, action, severity, summary, metadata, ip_address
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
    [
      schoolId,
      actorUserId,
      entityType,
      entityId,
      action,
      resolvedSeverity,
      resolvedSummary,
      JSON.stringify(metadata),
      ipAddress,
    ]
  );
};
