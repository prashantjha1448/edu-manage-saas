import { useCallback, useEffect, useState } from 'react';
import { Activity, Camera, Eye, RefreshCw, ShieldCheck } from 'lucide-react';
import { platformData } from '../api/platformClient.js';
import { formatDateTime, statusTone } from '../utils/formatters.js';

export default function UsageErrorsSupportPanel({ schools, selectedSchoolId, onSelectSchoolId }) {
  const [banner, setBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const [usageData, setUsageData] = useState(null);
  const [supportReason, setSupportReason] = useState('');
  const [supportView, setSupportView] = useState(null);
  const [supportLogs, setSupportLogs] = useState([]);

  const [errorSchoolFilter, setErrorSchoolFilter] = useState('');
  const [errorStatusFilter, setErrorStatusFilter] = useState('');
  const [errorEvents, setErrorEvents] = useState([]);

  const activeSchoolId = selectedSchoolId || (schools[0] ? String(schools[0].id) : '');

  const loadUsage = useCallback(async (schoolId) => {
    if (!schoolId) {
      setUsageData(null);
      return;
    }
    const data = await platformData(`/platform/schools/${schoolId}/usage`);
    setUsageData(data);
  }, []);

  const loadErrors = useCallback(async () => {
    const params = new URLSearchParams();
    if (errorSchoolFilter) params.set('schoolId', errorSchoolFilter);
    if (errorStatusFilter) params.set('statusCode', errorStatusFilter);
    params.set('limit', '50');
    const qs = params.toString();
    const data = await platformData(`/platform/errors?${qs}`);
    setErrorEvents(Array.isArray(data) ? data : []);
  }, [errorSchoolFilter, errorStatusFilter]);

  const loadSupportLogs = useCallback(async (schoolId) => {
    const qs = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
    const data = await platformData(`/platform/support-logs${qs}`);
    setSupportLogs(Array.isArray(data) ? data : []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      try {
        await Promise.all([
          loadUsage(activeSchoolId),
          loadErrors(),
          loadSupportLogs(activeSchoolId),
        ]);
      } catch (err) {
        if (!cancelled) setBanner({ type: 'error', text: err.message });
      }
    }
    hydrate();
    return () => {
      cancelled = true;
    };
  }, [activeSchoolId, loadUsage, loadErrors, loadSupportLogs]);

  async function handleTakeSnapshot() {
    if (!activeSchoolId) return;
    setBusy(true);
    setBanner(null);
    try {
      await platformData(`/platform/schools/${activeSchoolId}/usage/snapshot`, {
        method: 'POST',
      });
      await loadUsage(activeSchoolId);
      setBanner({ type: 'ok', text: 'Usage snapshot captured.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleSupportInspect(event) {
    event.preventDefault();
    if (!activeSchoolId) return;
    setBusy(true);
    setBanner(null);
    try {
      const qs = new URLSearchParams({ reason: supportReason.trim() }).toString();
      const data = await platformData(`/platform/schools/${activeSchoolId}/support-view?${qs}`);
      setSupportView(data);
      await loadSupportLogs(activeSchoolId);
      setBanner({
        type: 'ok',
        text: `Read-only support access logged (Audit ID #${data.auditLogId}).`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Usage, Errors and Audited Support">
      {banner && (
        <div className={`sa-banner ${banner.type}`} role="status" aria-live="polite">
          {banner.text}
        </div>
      )}

      <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>School Usage &amp; Audited Support Access</h2>
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Select a tenant school to inspect live usage snapshots or perform read-only audited support access.
            </p>
          </div>
          <div className="sa-actions">
            <label htmlFor="inspect-school" className="sa-muted">School:</label>
            <select
              id="inspect-school"
              value={activeSchoolId}
              onChange={(e) => {
                setSupportView(null);
                onSelectSchoolId(e.target.value);
              }}
              style={{ minHeight: 38, padding: '6px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              {schools.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
            <button type="button" className="sa-btn" onClick={handleTakeSnapshot} disabled={!activeSchoolId || busy}>
              <Camera size={15} aria-hidden="true" />
              Capture Snapshot
            </button>
          </div>
        </div>

        {usageData?.current && (
          <div className="sa-grid" style={{ marginBottom: 18 }}>
            <div className="sa-kpi">
              <span className="sa-muted">Active Students</span>
              <strong>
                {usageData.current.active_students} / {usageData.current.max_students ?? '—'}
              </strong>
            </div>
            <div className="sa-kpi">
              <span className="sa-muted">Active Teachers</span>
              <strong>{usageData.current.active_teachers}</strong>
            </div>
            <div className="sa-kpi">
              <span className="sa-muted">Active Staff</span>
              <strong>{usageData.current.active_staff}</strong>
            </div>
            <div className="sa-kpi">
              <span className="sa-muted">License Status</span>
              <strong style={{ fontSize: 22 }}>{usageData.current.license_status || 'none'}</strong>
            </div>
          </div>
        )}

        <form className="sa-form" onSubmit={handleSupportInspect} style={{ paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Read-Only Audited Support View</h3>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="sup-reason">Audit Reason (minimum 5 characters — written to support_access_logs)</label>
              <input
                id="sup-reason"
                required
                minLength={5}
                placeholder="e.g. Investigating ticket #412 login issue"
                value={supportReason}
                onChange={(e) => setSupportReason(e.target.value)}
              />
            </div>
          </div>
          <div className="sa-actions">
            <button type="submit" className="sa-btn primary" disabled={!activeSchoolId || busy}>
              <Eye size={15} aria-hidden="true" />
              View School Summary (Audited)
            </button>
          </div>
        </form>

        {supportView?.school && (
          <div className="sa-banner ok" style={{ marginTop: 14 }}>
            <div className="sa-actions" style={{ marginBottom: 6 }}>
              <ShieldCheck size={16} aria-hidden="true" />
              <strong>
                Read-Only Audited Snapshot — {supportView.school.name} (Audit #{supportView.auditLogId})
              </strong>
            </div>
            <div className="sa-muted">
              Slug: {supportView.school.slug} · Plan: {supportView.school.plan_code} · License:{' '}
              {supportView.school.license_status} (ends {formatDateTime(supportView.school.license_ends_at)}) ·
              Students: {supportView.school.active_students} · Teachers: {supportView.school.active_teachers} ·
              Pending Applications: {supportView.school.pending_applications}
            </div>
          </div>
        )}
      </div>

      <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <div className="sa-actions">
            <Activity size={18} aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 17 }}>Platform Error Events</h3>
          </div>
          <div className="sa-actions">
            <select
              aria-label="Filter errors by school"
              value={errorSchoolFilter}
              onChange={(e) => setErrorSchoolFilter(e.target.value)}
              style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              <option value="">All Schools</option>
              {schools.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.code}
                </option>
              ))}
            </select>
            <input
              aria-label="Filter errors by HTTP status code"
              type="number"
              placeholder="Status e.g. 500"
              value={errorStatusFilter}
              onChange={(e) => setErrorStatusFilter(e.target.value)}
              style={{ width: 140, minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            />
            <button type="button" className="sa-btn" onClick={loadErrors} disabled={busy}>
              <RefreshCw size={14} aria-hidden="true" />
              Reload
            </button>
          </div>
        </div>

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>School</th>
                <th>Route</th>
                <th>Status</th>
                <th>Message</th>
              </tr>
            </thead>
            <tbody>
              {errorEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="sa-muted">
                    No recorded error events match the filters.
                  </td>
                </tr>
              ) : (
                errorEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td>{formatDateTime(ev.created_at)}</td>
                    <td>{ev.school_code || ev.school_id || 'Platform'}</td>
                    <td className="sa-mono">
                      {ev.method} {ev.route}
                    </td>
                    <td>
                      <span className={`sa-badge ${ev.status_code >= 500 ? 'danger' : 'warn'}`}>
                        {ev.status_code}
                      </span>
                    </td>
                    <td>{ev.message}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sa-card">
        <h3 style={{ margin: '0 0 12px', fontSize: 17 }}>Support Access Audit Log</h3>
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Platform Admin</th>
                <th>School</th>
                <th>Reason</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {supportLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="sa-muted">
                    No support access entries logged yet.
                  </td>
                </tr>
              ) : (
                supportLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{formatDateTime(log.created_at)}</td>
                    <td>{log.platform_admin_email || log.platform_admin_name}</td>
                    <td>
                      <span className={`sa-badge ${statusTone('active')}`}>
                        {log.school_code || log.school_id}
                      </span>
                    </td>
                    <td>{log.reason}</td>
                    <td className="sa-mono">{log.ip_address || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
