import { useState } from 'react';
import { Award, Download, Printer, Search } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { PaginationBar, SkeletonRows, StatusPill } from './AdminUiPrimitives.jsx';

const CERT_TYPES = [
  ['tc', 'Transfer Certificate (TC)'],
  ['migration', 'Migration Certificate'],
  ['character', 'Character Certificate'],
  ['bonafide', 'Bonafide Certificate'],
  ['study', 'Study Certificate'],
];

const CERT_TITLE = {
  tc: 'OFFICIAL TRANSFER CERTIFICATE',
  migration: 'SCHOOL MIGRATION CERTIFICATE',
  character: 'CHARACTER & CONDUCT CERTIFICATE',
  bonafide: 'BONAFIDE STUDENT CERTIFICATE',
  study: 'STUDY CERTIFICATE',
};

export default function CertificatesPanel({ schoolId, students = [] }) {
  const { pushToast } = useToast();
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCert, setSelectedCert] = useState(null);
  const [issuing, setIssuing] = useState(false);

  const [form, setForm] = useState({
    studentId: '',
    certificateType: 'tc',
    reason: 'Relocation / Higher Studies',
    conduct: 'Good',
    remarks: '',
    issueDate: new Date().toISOString().slice(0, 10),
    isAlumni: false,
  });

  const certsQ = useAdminQuery(
    () => adminErpApi.listCertificates(schoolId, { type: typeFilter, search, page }),
    [schoolId, typeFilter, search, page]
  );

  async function handleIssue(e) {
    e.preventDefault();
    setIssuing(true);
    try {
      const res = await adminErpApi.issueCertificate(schoolId, {
        ...form,
        studentId: Number(form.studentId),
        isAlumni: form.certificateType === 'tc' ? Boolean(form.isAlumni) : false,
      });
      setSelectedCert(res?.data || null);
      pushToast(`${CERT_TITLE[form.certificateType] || 'Certificate'} issued.`);
      setForm((prev) => ({ ...prev, studentId: '', remarks: '', isAlumni: false }));
      await certsQ.reload();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setIssuing(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <form className="apple-card apple-form-grid" onSubmit={handleIssue}>
        <div className="apple-field">
          <label>Certificate Type</label>
          <select
            className="apple-select"
            value={form.certificateType}
            onChange={(e) => setForm({ ...form, certificateType: e.target.value })}
          >
            {CERT_TYPES.map(([val, label]) => (
              <option key={val} value={val}>{label}</option>
            ))}
          </select>
        </div>
        <div className="apple-field">
          <label>Student</label>
          <select
            className="apple-select"
            required
            value={form.studentId}
            onChange={(e) => setForm({ ...form, studentId: e.target.value })}
          >
            <option value="">Select Student</option>
            {students.map((st) => (
              <option key={st.id} value={st.id}>
                {st.full_name} ({st.scholar_number})
              </option>
            ))}
          </select>
        </div>
        <div className="apple-field">
          <label>Issue Date</label>
          <input
            type="date"
            className="apple-input"
            value={form.issueDate}
            onChange={(e) => setForm({ ...form, issueDate: e.target.value })}
          />
        </div>
        <div className="apple-field">
          <label>Conduct</label>
          <select className="apple-select" value={form.conduct} onChange={(e) => setForm({ ...form, conduct: e.target.value })}>
            {['Good', 'Very Good', 'Exemplary', 'Satisfactory'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="apple-field" style={{ gridColumn: 'span 2' }}>
          <label>Reason / Purpose</label>
          <input
            className="apple-input"
            required
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
          />
        </div>
        <div className="apple-field" style={{ gridColumn: 'span 2' }}>
          <label>Remarks (optional)</label>
          <input
            className="apple-input"
            placeholder="Any official note printed on certificate"
            value={form.remarks}
            onChange={(e) => setForm({ ...form, remarks: e.target.value })}
          />
        </div>
        {form.certificateType === 'tc' && (
          <div className="apple-field">
            <label>Alumni Flag</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: '0.45rem' }}>
              <input
                type="checkbox"
                checked={form.isAlumni}
                onChange={(e) => setForm({ ...form, isAlumni: e.target.checked })}
              />
              Mark student as Alumni (Passed Out)
            </label>
          </div>
        )}
        <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
          <button type="submit" className="apple-btn apple-btn-primary" disabled={issuing}>
            <Award size={15} aria-hidden="true" /> {issuing ? 'Issuing…' : 'Issue Certificate'}
          </button>
        </div>
      </form>

      {selectedCert && (
        <div className="apple-card" style={{ borderStyle: 'dashed', borderWidth: 2 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0 }}>{CERT_TITLE[selectedCert.certificate_type] || 'OFFICIAL CERTIFICATE'}</h3>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--apple-text-secondary)' }}>
                {selectedCert.school_name || 'School'} • Certificate No: <strong>{selectedCert.certificate_number}</strong>
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <button
                type="button"
                className="apple-btn apple-btn-primary apple-btn-sm"
                onClick={async () => {
                  try {
                    await adminErpApi.downloadCertificatePdf(schoolId, selectedCert.id, selectedCert.certificate_number);
                  } catch (err) {
                    pushToast(err.message, { type: 'error' });
                  }
                }}
              >
                <Download size={14} aria-hidden="true" /> Download PDF
              </button>
              <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => window.print()}>
                <Printer size={14} aria-hidden="true" /> Print
              </button>
            </div>
          </div>
          <p style={{ marginTop: '0.8rem', lineHeight: 1.6 }}>
            This is to certify that <strong>{selectedCert.student_name || `Student #${selectedCert.student_id}`}</strong>{' '}
            (Scholar No: <strong>{selectedCert.scholar_number || '—'}</strong>
            {selectedCert.last_class_name ? `, Class: ${selectedCert.last_class_name}` : ''}) has been issued a{' '}
            <strong>{CERT_TITLE[selectedCert.certificate_type] || selectedCert.certificate_type}</strong> on{' '}
            <strong>{String(selectedCert.issue_date || '').slice(0, 10) || new Date().toISOString().slice(0, 10)}</strong>.
            <br />
            Purpose / Reason: <strong>{selectedCert.reason || 'Academic record issuance'}</strong> • Conduct:{' '}
            <strong>{selectedCert.conduct || 'Good'}</strong>
            {selectedCert.remarks ? ` • Remarks: ${selectedCert.remarks}` : ''}
          </p>
        </div>
      )}

      <div className="apple-card">
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.85rem', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 280 }}>
            <Search size={15} aria-hidden="true" style={{ position: 'absolute', left: 10, top: 10, color: 'var(--apple-text-secondary)' }} />
            <input
              className="apple-input"
              style={{ paddingLeft: '2rem' }}
              placeholder="Search cert no, student, scholar..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
          <select
            className="apple-select"
            style={{ width: 'auto' }}
            value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
          >
            <option value="">All 5 Certificate Types</option>
            {CERT_TYPES.map(([val, label]) => (
              <option key={val} value={val}>{label}</option>
            ))}
          </select>
        </div>

        {certsQ.loading && !certsQ.data ? <SkeletonRows /> : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Issued student certificates">
            <table className="apple-table">
              <thead>
                <tr>
                  <th>Certificate No</th>
                  <th>Type</th>
                  <th>Student &amp; Scholar No</th>
                  <th>Reason &amp; Conduct</th>
                  <th>Issued</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {(certsQ.data?.items || []).map((c) => (
                  <tr key={c.id}>
                    <td><code>{c.certificate_number}</code></td>
                    <td><StatusPill status={c.certificate_type} /></td>
                    <td>
                      <strong>{c.student_name}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--apple-text-secondary)' }}>
                        {c.scholar_number} {c.last_class_name ? `• ${c.last_class_name}` : ''}
                      </div>
                    </td>
                    <td style={{ fontSize: '0.84rem' }}>{c.reason} • {c.conduct}</td>
                    <td style={{ fontSize: '0.82rem' }}>{String(c.issue_date || c.created_at || '').slice(0, 10)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setSelectedCert(c)}>
                          <Printer size={13} aria-hidden="true" /> Preview
                        </button>
                        <button
                          type="button"
                          className="apple-btn apple-btn-ghost apple-btn-sm"
                          onClick={async () => {
                            try {
                              await adminErpApi.downloadCertificatePdf(schoolId, c.id, c.certificate_number);
                            } catch (err) {
                              pushToast(err.message, { type: 'error' });
                            }
                          }}
                        >
                          <Download size={13} aria-hidden="true" /> PDF
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PaginationBar meta={certsQ.data?.meta} onPageChange={setPage} />
          </div>
        )}
      </div>
    </div>
  );
}
