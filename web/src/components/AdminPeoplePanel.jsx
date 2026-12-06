import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';

export default function AdminPeoplePanel({ schoolId, mode }) {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Transfer state
  const [transferForm, setTransferForm] = useState({
    sourceSchoolCode: '',
    scholarNumber: '',
    dob: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const endpointMap = {
        students: `/schools/${schoolId}/admin/students?limit=25${search ? `&search=${encodeURIComponent(search)}` : ''}`,
        teachers: `/schools/${schoolId}/admin/teachers?limit=25`,
        staff: `/schools/${schoolId}/admin/staff?limit=25`,
        applications: `/schools/${schoolId}/admin/applications?limit=25`,
        audit: `/schools/${schoolId}/admin/audit-logs?limit=25`,
      };
      const path = endpointMap[mode];
      if (!path) {
        setRows([]);
        setLoading(false);
        return;
      }
      const res = await apiRequest(path);
      const data = res?.data;
      setRows(Array.isArray(data) ? data : data?.items || data?.records || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [schoolId, mode, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleApplicationAction(appId, action) {
    setActionMsg('');
    try {
      if (action === 'verify-docs') {
        await apiRequest(`/schools/${schoolId}/onboarding/${appId}/verify-docs`, {
          method: 'POST',
          body: JSON.stringify({ docsVerified: true }),
        });
      } else if (action === 'approve') {
        await apiRequest(`/schools/${schoolId}/onboarding/${appId}/approve`, {
          method: 'POST',
        });
      } else if (action === 'reject') {
        await apiRequest(`/schools/${schoolId}/onboarding/${appId}/reject`, {
          method: 'POST',
          body: JSON.stringify({ rejectionReason: 'Incomplete verification' }),
        });
      }
      setActionMsg(`Application #${appId} updated (${action}).`);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function initiateTransfer(e) {
    e.preventDefault();
    setError('');
    setActionMsg('');
    try {
      const res = await apiRequest(`/schools/${schoolId}/transfers/initiate`, {
        method: 'POST',
        body: JSON.stringify(transferForm),
      });
      setActionMsg(
        `Transfer #${res?.data?.id || ''} initiated. Awaiting parent OTP consent.`
      );
      setTransferForm({ sourceSchoolCode: '', scholarNumber: '', dob: '' });
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
        <h2 style={{ margin: 0, textTransform: 'capitalize' }}>
          {mode === 'audit' ? 'School Audit Logs' : `${mode} Directory`}
        </h2>
        {mode === 'students' && (
          <search>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadData();
              }}
              style={{ display: 'flex', gap: '0.5rem' }}
            >
              <label htmlFor="student-search" className="visually-hidden">
                Search students
              </label>
              <input
                id="student-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or scholar ID"
                style={{ minHeight: 40, padding: '0.35rem 0.75rem', borderRadius: 8, border: '1px solid #94a3b8' }}
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                Search
              </button>
            </form>
          </search>
        )}
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}
      {actionMsg && (
        <div className="alert alert-success" role="status" style={{ marginBottom: '1rem' }}>
          {actionMsg}
        </div>
      )}

      {mode === 'applications' && (
        <form className="card form-stack" onSubmit={initiateTransfer} style={{ marginBottom: '1.25rem' }}>
          <h3 style={{ margin: 0 }}>Initiate Cross-School Student Transfer (OTP Consent)</h3>
          <div className="grid-auto">
            <div className="field">
              <label htmlFor="tr-code">Source School Code</label>
              <input
                id="tr-code"
                required
                value={transferForm.sourceSchoolCode}
                onChange={(e) =>
                  setTransferForm({ ...transferForm, sourceSchoolCode: e.target.value.toUpperCase() })
                }
                placeholder="e.g. CHH-KAT"
              />
            </div>
            <div className="field">
              <label htmlFor="tr-sch">Scholar Number</label>
              <input
                id="tr-sch"
                required
                value={transferForm.scholarNumber}
                onChange={(e) => setTransferForm({ ...transferForm, scholarNumber: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="tr-dob">Student DOB</label>
              <input
                id="tr-dob"
                type="date"
                required
                value={transferForm.dob}
                onChange={(e) => setTransferForm({ ...transferForm, dob: e.target.value })}
              />
            </div>
          </div>
          <div>
            <button type="submit" className="btn btn-primary btn-sm">
              Initiate Consent-Based Transfer
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p>Loading records for School #{schoolId}...</p>
      ) : (
        <div tabIndex={0} role="region" aria-label={`${mode} records table`} className="table-wrapper">
          <table className="data-table">
            <caption>
              Isolated records for School #{schoolId} ({rows.length})
            </caption>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Name / Summary</th>
                <th scope="col">Code / Type</th>
                <th scope="col">Status</th>
                {mode === 'applications' && <th scope="col">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={mode === 'applications' ? 5 : 4}>No records found.</td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" data-label="ID">
                      #{r.id}
                    </th>
                    <td data-label="Name / Summary">
                      {r.full_name || r.name || r.action || r.payload?.fullName || 'Record'}
                    </td>
                    <td data-label="Code / Type">
                      {r.scholar_number || r.employee_code || r.staff_type || r.applicant_type || r.entity_type || '-'}
                    </td>
                    <td data-label="Status">
                      {r.status || (r.created_at ? new Date(r.created_at).toLocaleDateString() : 'active')}
                    </td>
                    {mode === 'applications' && (
                      <td data-label="Actions" style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleApplicationAction(r.id, 'verify-docs')}
                        >
                          Verify Docs
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleApplicationAction(r.id, 'approve')}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleApplicationAction(r.id, 'reject')}
                        >
                          Reject
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
