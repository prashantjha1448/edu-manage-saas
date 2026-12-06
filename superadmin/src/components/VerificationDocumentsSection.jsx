import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { CheckCircle2, Eye, FileLock2, ShieldCheck, Upload, XCircle } from 'lucide-react';
import { selectPlatformAuth } from '../store/authSlice.js';
import {
  formatApiError,
  platformApi,
  uploadPrivateDocumentWithAuth,
  useLazyGetDocumentSignedUrlQuery,
  useReviewPrivateDocumentMutation,
  useUpdateSchoolVerificationCheckMutation,
  useUpdateVerificationCheckMutation,
} from '../store/platformApi.js';
import { formatDateTime, formatFileSize, statusTone } from '../utils/formatters.js';

const CHECK_LABELS = {
  udise: 'UDISE Verification',
  board_affiliation: 'Board Affiliation Verification',
  phone_callback: 'Official Phone Callback',
  email_verification: 'Official Email Verification',
  authorization_letter: 'Authorization Letter Review',
  agreement: 'Agreement Status',
};

const DOC_TYPE_LABELS = {
  registration_cert: 'Registration Certificate',
  affiliation_cert: 'Affiliation Certificate',
  authorization_letter: 'Authorization Letter (Letterhead + Stamp)',
  agreement: 'Signed Platform Agreement',
};

const CHECK_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_review', label: 'In Review' },
  { value: 'verified', label: 'Verified' },
  { value: 'failed', label: 'Failed' },
  { value: 'not_applicable', label: 'N/A (Not Applicable)' },
];

const PROHIBITED_DOC_RE = /(aadhaar|aadhar|uidai|voter[\s_-]?id|passport)/i;

export default function VerificationDocumentsSection({
  mode = 'application',
  entityId,
  verificationChecks = [],
  documents = [],
  sectionMode = 'all',
  onStatusBanner,
}) {
  const dispatch = useDispatch();
  const { accessToken } = useSelector(selectPlatformAuth);

  const [updateAppCheck, { isLoading: savingAppCheck }] = useUpdateVerificationCheckMutation();
  const [updateSchoolCheck, { isLoading: savingSchoolCheck }] =
    useUpdateSchoolVerificationCheckMutation();
  const [reviewDocument, { isLoading: reviewingDoc }] = useReviewPrivateDocumentMutation();
  const [fetchSignedUrl, { isFetching: signingUrl }] = useLazyGetDocumentSignedUrlQuery();

  const [docType, setDocType] = useState('registration_cert');
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [checkDrafts, setCheckDrafts] = useState({});
  const [docReviewNotes, setDocReviewNotes] = useState({});

  const busy = savingAppCheck || savingSchoolCheck || reviewingDoc || signingUrl || uploading;

  function emitBanner(type, text) {
    if (onStatusBanner) onStatusBanner({ type, text });
  }

  function getCheckDraft(check) {
    return (
      checkDrafts[check.check_type] || {
        status: check.status || 'pending',
        notes: check.notes || '',
      }
    );
  }

  async function handleSaveCheck(check) {
    const draft = getCheckDraft(check);
    try {
      if (mode === 'application') {
        await updateAppCheck({
          inquiryId: entityId,
          checkType: check.check_type,
          status: draft.status,
          notes: draft.notes,
        }).unwrap();
      } else {
        await updateSchoolCheck({
          schoolId: entityId,
          checkType: check.check_type,
          status: draft.status,
          notes: draft.notes,
        }).unwrap();
      }
      emitBanner('ok', `${CHECK_LABELS[check.check_type] || check.check_type} updated to ${draft.status}.`);
    } catch (err) {
      emitBanner('error', formatApiError(err));
    }
  }

  async function handleUploadDocument(event) {
    event.preventDefault();
    if (!selectedFile) {
      emitBanner('error', 'Choose a PDF, PNG, JPEG, or WebP document first.');
      return;
    }
    if (PROHIBITED_DOC_RE.test(selectedFile.name)) {
      emitBanner('error', 'Personal identity copies such as Aadhaar must not be uploaded.');
      return;
    }

    setUploading(true);
    try {
      await uploadPrivateDocumentWithAuth({
        accessToken,
        ...(mode === 'application' ? { inquiryId: entityId } : { schoolId: entityId }),
        documentType: docType,
        file: selectedFile,
      });
      setSelectedFile(null);
      dispatch(
        platformApi.util.invalidateTags(['ApplicationDetails', 'SchoolDetails', 'SchoolAuditLogs', 'Leads'])
      );
      emitBanner('ok', `${DOC_TYPE_LABELS[docType]} uploaded to private storage.`);
    } catch (err) {
      emitBanner('error', err?.message || 'Private document upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleReviewDocument(doc, reviewStatus) {
    try {
      await reviewDocument({
        documentId: doc.id,
        reviewStatus,
        reviewNotes: docReviewNotes[doc.id] ?? doc.review_notes ?? '',
      }).unwrap();
      emitBanner('ok', `${DOC_TYPE_LABELS[doc.document_type] || doc.document_type} marked ${reviewStatus}.`);
    } catch (err) {
      emitBanner('error', formatApiError(err));
    }
  }

  async function handleOpenSignedDocument(doc) {
    try {
      const signed = await fetchSignedUrl(doc.id).unwrap();
      if (signed?.url) {
        window.open(signed.url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      emitBanner('error', formatApiError(err, 'Failed to generate short-lived signed URL.'));
    }
  }

  return (
    <div className="sa-stack" style={{ gap: 14 }}>
      {(sectionMode === 'all' || sectionMode === 'documents') && (
        <div className="sa-subcard">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <div className="sa-actions">
              <FileLock2 size={16} aria-hidden="true" />
              <strong style={{ fontSize: 15 }}>Private Institutional Documents</strong>
            </div>
            <span className="sa-badge ok">Short-lived 120s Signed URLs</span>
          </div>

          <p className="sa-muted" style={{ margin: '0 0 12px', fontSize: 12.5 }}>
            Documents are stored privately and never exposed via public URLs. Only institutional PDFs/images
            (max 6 MB) are accepted. Do not upload Aadhaar or personal ID copies.
          </p>

          <form className="sa-form" onSubmit={handleUploadDocument} style={{ marginBottom: 14 }}>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor={`doc-type-${mode}-${entityId}`}>Document Type</label>
                <select
                  id={`doc-type-${mode}-${entityId}`}
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                >
                  {Object.entries(DOC_TYPE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sa-field">
                <label htmlFor={`doc-file-${mode}-${entityId}`}>Select File (PDF, PNG, JPG, WebP)</label>
                <input
                  id={`doc-file-${mode}-${entityId}`}
                  type="file"
                  accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
              </div>
              <div className="sa-field" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="sa-btn primary" disabled={busy || !selectedFile}>
                  <Upload size={14} aria-hidden="true" />
                  {uploading ? 'Uploading Privately…' : 'Upload Document'}
                </button>
              </div>
            </div>
          </form>

          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>File / Size</th>
                  <th>Status</th>
                  <th>Review Notes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="sa-muted">
                      No private verification documents uploaded yet.
                    </td>
                  </tr>
                ) : (
                  documents.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <strong>{DOC_TYPE_LABELS[doc.document_type] || doc.document_type}</strong>
                        <div className="sa-muted">{formatDateTime(doc.created_at)}</div>
                      </td>
                      <td>
                        <div>{doc.original_filename}</div>
                        <div className="sa-muted">
                          {formatFileSize(doc.file_size_bytes)} · {doc.storage_provider}
                        </div>
                      </td>
                      <td>
                        <span className={`sa-badge ${statusTone(doc.review_status)}`}>
                          {doc.review_status}
                        </span>
                        {doc.reviewed_by_name && (
                          <div className="sa-muted">By {doc.reviewed_by_name}</div>
                        )}
                      </td>
                      <td>
                        <input
                          aria-label={`Review notes for ${doc.original_filename}`}
                          placeholder="Review note…"
                          value={docReviewNotes[doc.id] ?? doc.review_notes ?? ''}
                          onChange={(e) =>
                            setDocReviewNotes((prev) => ({ ...prev, [doc.id]: e.target.value }))
                          }
                          style={{
                            width: '100%',
                            minWidth: 160,
                            padding: '6px 10px',
                            borderRadius: 8,
                            border: '1px solid var(--line)',
                            background: 'var(--bg)',
                            color: 'var(--fg)',
                          }}
                        />
                      </td>
                      <td>
                        <div className="sa-actions">
                          <button
                            type="button"
                            className="sa-btn"
                            onClick={() => handleOpenSignedDocument(doc)}
                            disabled={busy}
                          >
                            <Eye size={13} aria-hidden="true" />
                            View Privately
                          </button>
                          <button
                            type="button"
                            className="sa-btn primary"
                            onClick={() => handleReviewDocument(doc, 'approved')}
                            disabled={busy}
                          >
                            <CheckCircle2 size={13} aria-hidden="true" />
                            Approve
                          </button>
                          <button
                            type="button"
                            className="sa-btn danger"
                            onClick={() => handleReviewDocument(doc, 'rejected')}
                            disabled={busy}
                          >
                            <XCircle size={13} aria-hidden="true" />
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(sectionMode === 'all' || sectionMode === 'checks') && (
        <div className="sa-subcard">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <div className="sa-actions">
              <ShieldCheck size={16} aria-hidden="true" />
              <strong style={{ fontSize: 15 }}>Authenticity Verification Checklist (6 Mandatory Checks)</strong>
            </div>
          </div>

          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Verification Check</th>
                  <th>Status</th>
                  <th>Reviewer &amp; Timestamp</th>
                  <th>Verification Notes</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {verificationChecks.map((check) => {
                  const draft = getCheckDraft(check);
                  return (
                    <tr key={check.check_type}>
                      <td>
                        <strong>{CHECK_LABELS[check.check_type] || check.check_type}</strong>
                      </td>
                      <td>
                        <select
                          aria-label={`Status for ${check.check_type}`}
                          value={draft.status}
                          onChange={(e) =>
                            setCheckDrafts((prev) => ({
                              ...prev,
                              [check.check_type]: { ...draft, status: e.target.value },
                            }))
                          }
                          style={{
                            padding: '6px 10px',
                            borderRadius: 8,
                            border: '1px solid var(--line)',
                            background: 'var(--bg)',
                            color: 'var(--fg)',
                          }}
                        >
                          {CHECK_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div>{check.reviewer_name || 'Unreviewed'}</div>
                        <div className="sa-muted">{formatDateTime(check.reviewed_at)}</div>
                      </td>
                      <td>
                        <input
                          aria-label={`Notes for ${check.check_type}`}
                          placeholder="Callback ref / board site check note…"
                          value={draft.notes}
                          onChange={(e) =>
                            setCheckDrafts((prev) => ({
                              ...prev,
                              [check.check_type]: { ...draft, notes: e.target.value },
                            }))
                          }
                          style={{
                            width: '100%',
                            minWidth: 190,
                            padding: '6px 10px',
                            borderRadius: 8,
                            border: '1px solid var(--line)',
                            background: 'var(--bg)',
                            color: 'var(--fg)',
                          }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="sa-btn primary"
                          onClick={() => handleSaveCheck(check)}
                          disabled={busy}
                        >
                          Save Check
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
