import { pool } from '../../config/db.js';

export const recordAuditLog = async (
  { schoolId = null, actorUserId = null, entityType, entityId, action, metadata = {}, ipAddress = null },
  client = pool
) => {
  await client.query(
    `INSERT INTO audit_logs (
       school_id, actor_user_id, entity_type, entity_id, action, metadata, ip_address
     )
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [schoolId, actorUserId, entityType, entityId, action, JSON.stringify(metadata), ipAddress]
  );
};
