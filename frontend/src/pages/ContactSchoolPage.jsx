import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, PhoneCall, Send } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import SeoHead from '../components/SeoHead.jsx';

const INDIAN_STATES_UTS = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi (NCT)',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export default function ContactSchoolPage() {
  const [form, setForm] = useState({
    schoolName: '',
    board: 'CBSE',
    city: '',
    state: 'Bihar',
    studentCountEstimate: '',
    contactName: '',
    contactDesignation: 'Principal / Director',
    contactEmail: '',
    contactPhone: '',
    preferredSlug: '',
    preferredDomain: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest('/platform/inquiries', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          studentCountEstimate: form.studentCountEstimate
            ? Number(form.studentCountEstimate)
            : null,
        }),
      });
      setSubmitted(res?.data || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <SeoHead
        title="Contact & School Onboarding Across India — EduCampus India"
        description="Request your school ID, white-label website, and isolated ERP + Android app anywhere in India. CBSE, ICSE, IB, and State Board schools supported."
        keywords="school onboarding India, request school ERP demo, CBSE software contact"
        canonicalPath="/contact"
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'ContactPage',
          name: 'EduCampus India School Onboarding',
          areaServed: 'India',
        }}
      />
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              <Building2 size={20} />
            </span>
            <span>EduCampus India — School Onboarding</span>
          </Link>
          <nav aria-label="Primary">
            <ul className="nav-links">
              <li>
                <Link to="/">Schools Directory</Link>
              </li>
              <li>
                <Link to="/login" className="btn btn-secondary btn-sm">
                  Portal / Owner Login
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <main className="container" style={{ paddingBlock: '2.5rem', maxWidth: 820 }}>
        <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: '1rem' }}>
          <ArrowLeft size={15} aria-hidden="true" /> Back to Platform Home
        </Link>

        <h1 style={{ marginTop: 0 }}>Onboard Your School Anywhere in India</h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
          Submit your school details below. Our platform team will contact your management,
          verify your institution, generate your dedicated School ID &amp; custom website, and issue
          your School Admin credentials.
        </p>

        {submitted ? (
          <section className="card" aria-live="polite">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#166534' }}>
              <CheckCircle2 size={28} aria-hidden="true" />
              <h2 style={{ margin: 0 }}>Onboarding Request Received</h2>
            </div>
            <p style={{ marginTop: '0.85rem' }}>
              Thank you, <strong>{submitted.contact_name}</strong>. Your inquiry for{' '}
              <strong>{submitted.school_name}</strong> ({submitted.city}, {submitted.state}) has
              been logged.
            </p>
            <div className="alert alert-info">
              Reference ID: <strong>{submitted.reference_code}</strong> • Status:{' '}
              <strong>{submitted.status?.toUpperCase()}</strong>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem' }}>
              Our team will reach out on <strong>{submitted.contact_phone}</strong> /{' '}
              <strong>{submitted.contact_email}</strong> to provision your school&apos;s isolated
              portal and Admin access.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <Link to="/" className="btn btn-primary">
                Back to Directory
              </Link>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSubmitted(null);
                  setForm({
                    schoolName: '',
                    board: 'CBSE',
                    city: '',
                    state: 'Bihar',
                    studentCountEstimate: '',
                    contactName: '',
                    contactDesignation: 'Principal / Director',
                    contactEmail: '',
                    contactPhone: '',
                    preferredSlug: '',
                    preferredDomain: '',
                    message: '',
                  });
                }}
              >
                Submit Another Inquiry
              </button>
            </div>
          </section>
        ) : (
          <form className="card form-stack" onSubmit={handleSubmit}>
            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}

            <div className="grid-auto">
              <div className="field">
                <label htmlFor="inq-school">School Name *</label>
                <input
                  id="inq-school"
                  required
                  value={form.schoolName}
                  onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                  placeholder="e.g. St. Xavier High School"
                />
              </div>
              <div className="field">
                <label htmlFor="inq-board">Affiliation / Board *</label>
                <select
                  id="inq-board"
                  value={form.board}
                  onChange={(e) => setForm({ ...form, board: e.target.value })}
                >
                  <option value="CBSE">CBSE</option>
                  <option value="ICSE / ISC">ICSE / ISC</option>
                  <option value="State Board">State Board</option>
                  <option value="IB / Cambridge">IB / Cambridge</option>
                  <option value="Pre-School / Other">Pre-School / Other</option>
                </select>
              </div>
            </div>

            <div className="grid-auto">
              <div className="field">
                <label htmlFor="inq-city">City / District *</label>
                <input
                  id="inq-city"
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="e.g. Patna, Pune, Bengaluru, Katihar..."
                />
              </div>
              <div className="field">
                <label htmlFor="inq-state">State / Union Territory *</label>
                <select
                  id="inq-state"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                >
                  {INDIAN_STATES_UTS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="inq-count">Approx. Students</label>
                <input
                  id="inq-count"
                  type="number"
                  min={1}
                  value={form.studentCountEstimate}
                  onChange={(e) => setForm({ ...form, studentCountEstimate: e.target.value })}
                  placeholder="e.g. 1200"
                />
              </div>
            </div>

            <div className="grid-auto">
              <div className="field">
                <label htmlFor="inq-cname">Contact Person Name *</label>
                <input
                  id="inq-cname"
                  required
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  placeholder="Principal / Director Name"
                />
              </div>
              <div className="field">
                <label htmlFor="inq-cdesig">Designation *</label>
                <input
                  id="inq-cdesig"
                  required
                  value={form.contactDesignation}
                  onChange={(e) => setForm({ ...form, contactDesignation: e.target.value })}
                />
              </div>
            </div>

            <div className="grid-auto">
              <div className="field">
                <label htmlFor="inq-email">Official Email *</label>
                <input
                  id="inq-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={form.contactEmail}
                  onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                  placeholder="principal@yourschool.edu.in"
                />
              </div>
              <div className="field">
                <label htmlFor="inq-phone">Phone / WhatsApp Number *</label>
                <input
                  id="inq-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={form.contactPhone}
                  onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                  placeholder="+919876543210"
                />
              </div>
            </div>

            <div className="grid-auto">
              <div className="field">
                <label htmlFor="inq-slug">Preferred Portal URL Slug (optional)</label>
                <input
                  id="inq-slug"
                  value={form.preferredSlug}
                  onChange={(e) =>
                    setForm({ ...form, preferredSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })
                  }
                  placeholder="e.g. st-xavier-patna"
                />
              </div>
              <div className="field">
                <label htmlFor="inq-domain">School Custom Domain (optional)</label>
                <input
                  id="inq-domain"
                  value={form.preferredDomain}
                  onChange={(e) => setForm({ ...form, preferredDomain: e.target.value.toLowerCase() })}
                  placeholder="e.g. stxavierpatna.com"
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="inq-msg">Requirements / Message (optional)</label>
              <textarea
                id="inq-msg"
                rows={3}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                placeholder="Tell us about your classes, transport routes, fee modules, or custom website needs..."
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <PhoneCall size={15} aria-hidden="true" /> Our team contacts every school before activating IDs.
              </span>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <Send size={16} aria-hidden="true" />
                {submitting ? 'Submitting...' : 'Submit School Request'}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
