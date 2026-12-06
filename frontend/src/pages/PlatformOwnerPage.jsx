import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, CheckCircle2, KeyRound, LogOut, Phone, RefreshCw, School, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import SeoHead from '../components/SeoHead.jsx';
import { useAuth } from '../context/AuthContext.jsx';

function suggestCode(name, city) {
  const words = (name || 'SCH')
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
  const cityPart = (city || 'IN').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase();
  return `${words || 'SCH'}-${cityPart || 'IN'}`;
}

function suggestSlug(name) {
  return (name || 'school')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

export default function PlatformOwnerPage() {
  const navigate = useNavigate();
  const { user, loading, isAuthenticated, logout } = useAuth();
  const provisionDialogRef = useRef(null);

  const [tab, setTab] = useState('inquiries');
  const [statusFilter, setStatusFilter] = useState('');
  const [inquiries, setInquiries] = useState([]);
  const [schools, setSchools] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [provisionResult, setProvisionResult] = useState(null);

  const [selectedInquiry, setSelectedInquiry] = useState(null);
  const [provForm, setProvForm] = useState({
    schoolCode: '',
    slug: '',
    customDomain: '',
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    adminPassword: '',
    primaryColor: '#1d4ed8',
    reviewNotes: '',
  });
  const [provLoading, setProvLoading] = useState(false);

  const loadAll = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [inqRes, schRes] = await Promise.all([
        apiRequest(`/platform/inquiries${statusFilter ? `?status=${statusFilter}` : ''}`),
        apiRequest('/platform/schools'),
      ]);
      setInquiries(inqRes?.data || []);
      setSchools(schRes?.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    if (!loading && (!isAuthenticated || !user?.isPlatformAdmin)) {
      navigate('/login', { replace: true });
    }
  }, [loading, isAuthenticated, user, navigate]);

  useEffect(() => {
    if (isAuthenticated && user?.isPlatformAdmin) {
      loadAll();
    }
  }, [isAuthenticated, user, loadAll]);

  function openProvisionModal(inq) {
    setSelectedInquiry(inq);
    setError('');
    setProvForm({
      schoolCode: suggestCode(inq.school_name, inq.city),
      slug: inq.preferred_slug || suggestSlug(inq.school_name),
      customDomain: inq.preferred_domain || '',
      adminName: inq.contact_name,
      adminEmail: inq.contact_email,
      adminPhone: inq.contact_phone,
      adminPassword: `Sch@${Math.floor(100000 + Math.random() * 900000)}`,
      primaryColor: '#1d4ed8',
      reviewNotes: inq.review_notes || '',
    });
    provisionDialogRef.current?.showModal();
  }

  async function updateStatus(inquiryId, status) {
    setError('');
    try {
      await apiRequest(`/platform/inquiries/${inquiryId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleProvision(e) {
    e.preventDefault();
    if (!selectedInquiry) return;
    setProvLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/platform/inquiries/${selectedInquiry.id}/provision`, {
        method: 'POST',
        body: JSON.stringify(provForm),
      });
      setProvisionResult({
        ...res?.data,
        tempPassword: provForm.adminPassword,
      });
      provisionDialogRef.current?.close();
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setProvLoading(false);
    }
  }

  if (loading || !user?.isPlatformAdmin) {
    return (
      <main className="container" style={{ paddingBlock: '3rem' }}>
        <p>Checking Platform Owner authorization...</p>
      </main>
    );
  }

  return (
    <div>
      <SeoHead
        title="Platform Owner Console — EduCampus India"
        description="Provision schools and manage Pan-India onboarding inquiries."
        robots="noindex, nofollow"
      />
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              <ShieldCheck size={20} />
            </span>
            <span>Platform Owner Console — Pan-India SaaS</span>
          </Link>
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
            <Link to="/" className="btn btn-secondary btn-sm">
              Public Directory
            </Link>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                await logout();
                navigate('/', { replace: true });
              }}
            >
              <LogOut size={15} aria-hidden="true" /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="container" style={{ paddingBlock: '2rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '1rem', alignItems: 'center', marginBottom: '1.25rem' }}>
          <div>
            <h1 style={{ margin: 0 }}>School Onboarding &amp; Tenant Provisioning</h1>
            <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)' }}>
              Contact requesting schools across India, generate their unique School ID/Code, and
              issue isolated School Admin access.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'inquiries' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab('inquiries')}
            >
              Inquiries ({inquiries.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'schools' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab('schools')}
            >
              Active Schools ({schools.length})
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll}>
              <RefreshCw size={14} aria-hidden="true" /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        {provisionResult && (
          <div className="card alert-success" role="status" style={{ marginBottom: '1.25rem', borderColor: '#86efac' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '1.05rem' }}>
              <CheckCircle2 size={20} aria-hidden="true" />
              School Provisioned &amp; Admin Access Ready to Share
            </div>
            <p style={{ margin: '0.5rem 0' }}>
              Send these credentials to <strong>{provisionResult.admin?.name}</strong>:
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
              <li>
                <strong>School Name:</strong> {provisionResult.school?.name} (Tenant ID:{' '}
                <code>#{provisionResult.school?.id}</code>, Code:{' '}
                <code>{provisionResult.school?.code}</code>)
              </li>
              <li>
                <strong>School Website URL:</strong>{' '}
                <Link to={`/s/${provisionResult.site?.slug}`}>
                  {window.location.origin}/s/{provisionResult.site?.slug}
                </Link>
              </li>
              <li>
                <strong>Admin Login Email:</strong> <code>{provisionResult.admin?.email}</code>
              </li>
              <li>
                <strong>Temporary Password:</strong> <code>{provisionResult.tempPassword}</code>
              </li>
            </ul>
          </div>
        )}

        {tab === 'inquiries' && (
          <section>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
              {['', 'pending', 'contacted', 'provisioned', 'rejected'].map((st) => (
                <button
                  key={st || 'all'}
                  type="button"
                  className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st ? st.toUpperCase() : 'ALL'}
                </button>
              ))}
            </div>

            {busy ? (
              <p>Loading school inquiries...</p>
            ) : (
              <div tabIndex={0} role="region" aria-label="School inquiries table" className="table-wrapper">
                <table className="data-table">
                  <caption>Pan-India School Onboarding Inquiries ({inquiries.length})</caption>
                  <thead>
                    <tr>
                      <th scope="col">Ref</th>
                      <th scope="col">School &amp; Location</th>
                      <th scope="col">Contact Person</th>
                      <th scope="col">Status</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inquiries.length === 0 ? (
                      <tr>
                        <td colSpan={5}>No inquiries found.</td>
                      </tr>
                    ) : (
                      inquiries.map((inq) => (
                        <tr key={inq.id}>
                          <th scope="row" data-label="Ref">
                            <code>{inq.reference_code}</code>
                          </th>
                          <td data-label="School & Location">
                            <strong>{inq.school_name}</strong>
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                              {inq.board} • {inq.city}, {inq.state}
                              {inq.student_count_estimate ? ` • ~${inq.student_count_estimate} students` : ''}
                            </div>
                          </td>
                          <td data-label="Contact Person">
                            {inq.contact_name} ({inq.contact_designation})
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                              {inq.contact_email} • {inq.contact_phone}
                            </div>
                          </td>
                          <td data-label="Status">
                            <span className="badge">{inq.status.toUpperCase()}</span>
                            {inq.provisioned_school_code && (
                              <div style={{ fontSize: '0.78rem', marginTop: 4 }}>
                                Code: <code>{inq.provisioned_school_code}</code>
                              </div>
                            )}
                          </td>
                          <td data-label="Actions">
                            {inq.status === 'provisioned' ? (
                              <Link
                                to={`/s/${inq.provisioned_slug}`}
                                className="btn btn-secondary btn-sm"
                              >
                                Open School Site
                              </Link>
                            ) : (
                              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                {inq.status === 'pending' && (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => updateStatus(inq.id, 'contacted')}
                                  >
                                    <Phone size={13} aria-hidden="true" /> Mark Contacted
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => openProvisionModal(inq)}
                                >
                                  <KeyRound size={13} aria-hidden="true" /> Generate ID &amp; Grant Access
                                </button>
                                {inq.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => updateStatus(inq.id, 'rejected')}
                                  >
                                    Reject
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === 'schools' && (
          <div className="grid-auto">
            {schools.map((s) => (
              <article key={s.id} className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="brand-mark" style={{ background: s.primary_color || '#1d4ed8' }}>
                    <School size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.02rem' }}>{s.name}</h2>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      {s.city}, {s.state} • Code: <code>{s.code}</code>
                    </span>
                  </div>
                </div>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                  Students: <strong>{s.active_students}</strong> • Teachers:{' '}
                  <strong>{s.active_teachers}</strong>
                </p>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <Link to={`/s/${s.slug}`} className="btn btn-secondary btn-sm">
                    <Building2 size={14} aria-hidden="true" /> Public Site
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <dialog ref={provisionDialogRef} className="app-dialog" aria-labelledby="prov-title">
        <h2 id="prov-title" style={{ marginTop: 0 }}>
          Generate School ID &amp; Admin Access
        </h2>
        {selectedInquiry && (
          <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
            Provisioning <strong>{selectedInquiry.school_name}</strong> ({selectedInquiry.city},{' '}
            {selectedInquiry.state})
          </p>
        )}
        <form className="form-stack" onSubmit={handleProvision}>
          <div className="grid-auto">
            <div className="field">
              <label htmlFor="prov-code">Unique School Code *</label>
              <input
                id="prov-code"
                required
                value={provForm.schoolCode}
                onChange={(e) => setProvForm({ ...provForm, schoolCode: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="field">
              <label htmlFor="prov-slug">Website Slug *</label>
              <input
                id="prov-slug"
                required
                value={provForm.slug}
                onChange={(e) => setProvForm({ ...provForm, slug: e.target.value.toLowerCase() })}
              />
            </div>
          </div>

          <div className="grid-auto">
            <div className="field">
              <label htmlFor="prov-domain">Custom Domain (optional)</label>
              <input
                id="prov-domain"
                value={provForm.customDomain}
                onChange={(e) => setProvForm({ ...provForm, customDomain: e.target.value.toLowerCase() })}
                placeholder="e.g. schoolname.com"
              />
            </div>
            <div className="field">
              <label htmlFor="prov-color">Brand Color</label>
              <input
                id="prov-color"
                type="color"
                value={provForm.primaryColor}
                onChange={(e) => setProvForm({ ...provForm, primaryColor: e.target.value })}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="prov-aname">School Admin Name *</label>
            <input
              id="prov-aname"
              required
              value={provForm.adminName}
              onChange={(e) => setProvForm({ ...provForm, adminName: e.target.value })}
            />
          </div>

          <div className="grid-auto">
            <div className="field">
              <label htmlFor="prov-aemail">Admin Login Email *</label>
              <input
                id="prov-aemail"
                type="email"
                required
                value={provForm.adminEmail}
                onChange={(e) => setProvForm({ ...provForm, adminEmail: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="prov-aphone">Admin Phone *</label>
              <input
                id="prov-aphone"
                required
                value={provForm.adminPhone}
                onChange={(e) => setProvForm({ ...provForm, adminPhone: e.target.value })}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="prov-apass">Temporary Admin Password *</label>
            <input
              id="prov-apass"
              required
              minLength={8}
              value={provForm.adminPassword}
              onChange={(e) => setProvForm({ ...provForm, adminPassword: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="prov-notes">Verification Notes (optional)</label>
            <input
              id="prov-notes"
              value={provForm.reviewNotes}
              onChange={(e) => setProvForm({ ...provForm, reviewNotes: e.target.value })}
              placeholder="Verified over call with Principal"
            />
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => provisionDialogRef.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={provLoading}>
              {provLoading ? 'Provisioning...' : 'Provision School & Create Admin'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
