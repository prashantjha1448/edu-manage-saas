import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { ExternalLink, FileCheck2, Plus, RefreshCw } from 'lucide-react';
import { setActiveTab, setDetailSchoolId } from '../store/authSlice.js';
import { formatApiError, useGetLeadsQuery } from '../store/platformApi.js';
import { formatDateOnly, formatDateTime, statusTone } from '../utils/formatters.js';
import CreateSchoolWizard from './CreateSchoolWizard.jsx';

const VERIFICATION_FILTERS = [
  { value: '', label: 'All Applications' },
  { value: 'lead', label: 'Lead' },
  { value: 'verifying', label: 'Verifying' },
  { value: 'verified', label: 'Verified' },
  { value: 'agreement_signed', label: 'Agreement Signed' },
  { value: 'active', label: 'Active' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'suspended', label: 'Suspended' },
];

export default function LeadsPanel({ plans }) {
  const dispatch = useDispatch();
  const [verificationFilter, setVerificationFilter] = useState('');
  const [searchText, setSearchText] = useState('');
  const [activeWizard, setActiveWizard] = useState(null); // { mode: 'new' } | { mode: 'review', inquiryId }
  const [banner, setBanner] = useState(null);

  const {
    data: applications = [],
    isFetching: loading,
    error: fetchError,
    refetch,
  } = useGetLeadsQuery({ verificationStatus: verificationFilter, search: searchText });

  if (activeWizard) {
    return (
      <CreateSchoolWizard
        plans={plans}
        initialInquiryId={activeWizard.inquiryId || null}
        onClose={() => setActiveWizard(null)}
        onCompleted={(schoolId) => {
          setActiveWizard(null);
          dispatch(setDetailSchoolId(schoolId));
          dispatch(setActiveTab('schools'));
        }}
      />
    );
  }

  const displayError = banner || (fetchError ? { type: 'error', text: formatApiError(fetchError) } : null);

  return (
    <section aria-label="Applications and School Verification Workflow">
      {displayError && (
        <div className={`sa-banner ${displayError.type}`} role="status" aria-live="polite">
          {displayError.text}
        </div>
      )}

      <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>Applications &amp; Verification</h1>
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Pipeline: lead → verifying → verified → agreement_signed → active (approval gated until all mandatory checks pass).
            </p>
          </div>
          <div className="sa-actions">
            <input
              aria-label="Search applications by name, UDISE, or reference"
              placeholder="Search school, UDISE, ref…"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              style={{
                minHeight: 38,
                padding: '6px 12px',
                borderRadius: 10,
                border: '1px solid var(--line)',
                background: 'var(--bg)',
                color: 'var(--fg)',
              }}
            />
            <label htmlFor="app-verif-filter" className="sa-muted">Stage:</label>
            <select
              id="app-verif-filter"
              value={verificationFilter}
              onChange={(e) => setVerificationFilter(e.target.value)}
              style={{
                minHeight: 38,
                padding: '6px 12px',
                borderRadius: 10,
                border: '1px solid var(--line)',
                background: 'var(--bg)',
                color: 'var(--fg)',
              }}
            >
              {VERIFICATION_FILTERS.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button type="button" className="sa-btn" onClick={refetch} disabled={loading}>
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              className="sa-btn primary"
              onClick={() => {
                setBanner(null);
                setActiveWizard({ mode: 'new' });
              }}
            >
              <Plus size={15} aria-hidden="true" />
              New School Application
            </button>
          </div>
        </div>

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>School Name</th>
                <th>Application Date</th>
                <th>Board</th>
                <th>UDISE Code</th>
                <th>Verification Status</th>
                <th>Document Status</th>
                <th>Assigned Reviewer</th>
                <th>Last Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {applications.length === 0 ? (
                <tr>
                  <td colSpan={9} className="sa-muted">
                    {loading ? 'Loading applications…' : 'No applications match the selected verification stage.'}
                  </td>
                </tr>
              ) : (
                applications.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <button
                        type="button"
                        className="sa-link-btn"
                        onClick={() => setActiveWizard({ mode: 'review', inquiryId: app.id })}
                      >
                        {app.school_name}
                      </button>
                      <div className="sa-muted">
                        <span className="sa-mono">{app.reference_code}</span>
                        {app.school_code ? ` · ${app.school_code}` : ''}
                        {app.city ? ` · ${app.city}` : ''}
                      </div>
                    </td>
                    <td className="sa-muted">{formatDateOnly(app.created_at)}</td>
                    <td>{app.board || '—'}</td>
                    <td className="sa-mono">{app.udise_code || '—'}</td>
                    <td>
                      <span className={`sa-badge ${statusTone(app.verification_status)}`}>
                        {app.verification_status || 'lead'}
                      </span>
                      {typeof app.checks_total_count === 'number' && app.checks_total_count > 0 && (
                        <div className="sa-muted">
                          {app.checks_passed_count ?? 0}/{app.checks_total_count} checks
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`sa-badge ${statusTone(app.document_status)}`}>
                        {app.document_status || 'pending'}
                      </span>
                      {typeof app.docs_total_count === 'number' && app.docs_total_count > 0 && (
                        <div className="sa-muted">
                          {app.docs_approved_count ?? 0}/{app.docs_total_count} approved
                        </div>
                      )}
                    </td>
                    <td>{app.assigned_reviewer_name || 'Unassigned'}</td>
                    <td className="sa-muted">{formatDateTime(app.updated_at)}</td>
                    <td>
                      <div className="sa-actions">
                        <button
                          type="button"
                          className="sa-btn primary"
                          onClick={() => setActiveWizard({ mode: 'review', inquiryId: app.id })}
                        >
                          <FileCheck2 size={14} aria-hidden="true" />
                          Verify / Review
                        </button>
                        {app.provisioned_school_id && (
                          <button
                            type="button"
                            className="sa-btn"
                            onClick={() => {
                              dispatch(setDetailSchoolId(String(app.provisioned_school_id)));
                              dispatch(setActiveTab('schools'));
                            }}
                          >
                            <ExternalLink size={14} aria-hidden="true" />
                            Profile
                          </button>
                        )}
                      </div>
                    </td>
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
