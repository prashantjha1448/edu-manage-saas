import { useState } from 'react';
import { Eye, FileSearch, RefreshCw, X } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { EmptyState, SkeletonRows, StatusPill } from './AdminUiPrimitives.jsx';

export default function SchoolAuditLogsPanel({ schoolId }) {
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  const auditQ = useAdminQuery(
    () =>
      adminErpApi.listAuditLogs(schoolId, {
        limit: 50,
        search: search || undefined,
        severity: severity || undefined,
      }),
    [schoolId, search, severity]
  );

  const rows = Array.isArray(auditQ.data) ? auditQ.data : auditQ.data?.items || [];

  return (
    <div className="apple-card" style={{ display: 'grid', gap: '0.85rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontFamily: 'var(--apple-font)' }}>
            School Audit Logs
          </h3>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--apple-text-secondary)' }}>
            Immutable security and operational change log across this school tenant.
          </p>
        </div>
        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => auditQ.reload()}>
          <RefreshCw size={13} aria-hidden="true" /> Refresh
        </button>
      </div>

      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
        <input
          className="apple-input"
          style={{ flex: '1 1 240px' }}
          placeholder="Search action, user, entity, or description..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Filter by severity"
          className="apple-select"
          style={{ width: 'auto', minWidth: 150 }}
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
        >
          <option value="">All Severities</option>
          <option value="info">Info</option>
          <option value="warning">Warning</option>
          <option value="critical">Critical</option>
        </select>
      </div>

      {auditQ.loading && !auditQ.data ? (
        <SkeletonRows rows={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FileSearch}
          title="No audit events match this filter"
          description="Operational and security actions performed in your school appear here."
        />
      ) : (
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Audit logs viewer">
          <table className="apple-table">
            <thead>
              <tr>
                <th>Severity</th>
                <th>Time</th>
                <th>User</th>
                <th>Role</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Short Description</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((log) => (
                <tr key={log.id}>
                  <td><StatusPill status={log.severity || 'info'} /></td>
                  <td>{String(log.created_at).slice(0, 19).replace('T', ' ')}</td>
                  <td>{log.actor_name || `User #${log.actor_user_id || 'System'}`}</td>
                  <td><span className="apple-pill apple-pill-info">{log.actor_role || 'system'}</span></td>
                  <td><strong>{log.action}</strong></td>
                  <td>{log.entity_type} #{log.entity_id}</td>
                  <td style={{ maxWidth: 260 }}>{log.summary || `${log.action} on ${log.entity_type}`}</td>
                  <td>
                    <button
                      type="button"
                      className="apple-btn apple-btn-ghost apple-btn-sm"
                      aria-label={`View full details for audit log ${log.id}`}
                      onClick={async () => {
                        try {
                          const res = await adminErpApi.getAuditLogDetail(schoolId, log.id);
                          setSelectedLog(res.data);
                        } catch {
                          setSelectedLog(log);
                        }
                      }}
                    >
                      <Eye size={14} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedLog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-detail-title"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 70,
            padding: '1rem',
          }}
        >
          <div className="apple-card" style={{ width: 'min(620px, 100%)', maxHeight: '88vh', overflowY: 'auto', display: 'grid', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h4 id="audit-detail-title" style={{ margin: 0, fontSize: '1.05rem', fontFamily: 'var(--apple-font)' }}>
                Audit Event #{selectedLog.id}
              </h4>
              <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setSelectedLog(null)}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.5rem', fontSize: '0.84rem' }}>
              <div><strong>Severity:</strong> <StatusPill status={selectedLog.severity || 'info'} /></div>
              <div><strong>Timestamp:</strong> {String(selectedLog.created_at).slice(0, 19).replace('T', ' ')}</div>
              <div><strong>Actor:</strong> {selectedLog.actor_name || 'System'} ({selectedLog.actor_email || '—'})</div>
              <div><strong>Role:</strong> {selectedLog.actor_role || 'system'}</div>
              <div><strong>Action:</strong> <code>{selectedLog.action}</code></div>
              <div><strong>Entity:</strong> {selectedLog.entity_type} #{selectedLog.entity_id}</div>
              <div><strong>IP Address:</strong> {selectedLog.ip_address || '—'}</div>
            </div>
            <div>
              <strong style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.84rem' }}>Summary</strong>
              <p style={{ margin: 0, fontSize: '0.86rem' }}>{selectedLog.summary}</p>
            </div>
            <div>
              <strong style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.84rem' }}>Metadata Payload</strong>
              <pre
                style={{
                  margin: 0,
                  padding: '0.75rem',
                  borderRadius: 10,
                  background: 'var(--apple-surface-muted)',
                  fontSize: '0.78rem',
                  overflowX: 'auto',
                }}
              >
                {JSON.stringify(selectedLog.metadata || {}, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
