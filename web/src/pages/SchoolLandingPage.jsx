import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, MapPin, Phone, PlayCircle, School, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import SeoHead from '../components/SeoHead.jsx';
import { useTenant } from '../context/TenantContext.jsx';

export default function SchoolLandingPage() {
  const { slug } = useParams();
  const { activeSite, resolvingSite, resolveSchool } = useTenant();
  const applyDialogRef = useRef(null);

  const [applyForm, setApplyForm] = useState({
    applicantType: 'student',
    fullName: '',
    phone: '',
    email: '',
    dob: '2013-04-15',
    className: 'Class 6',
    guardianName: '',
  });
  const [applyStatus, setApplyStatus] = useState(null);
  const [applyError, setApplyError] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (slug && activeSite?.slug !== slug) {
      resolveSchool({ slug });
    }
  }, [slug, activeSite?.slug, resolveSchool]);

  if (resolvingSite) {
    return (
      <main className="container" style={{ paddingBlock: '4rem' }}>
        <p>Loading school website...</p>
      </main>
    );
  }

  if (!activeSite) {
    return (
      <main className="container" style={{ paddingBlock: '4rem' }}>
        <h1>School Website Not Found</h1>
        <p>No school matches this URL or custom domain.</p>
        <Link to="/login" className="btn btn-primary">
          Go to School Sign In
        </Link>
      </main>
    );
  }

  const highlights = Array.isArray(activeSite.highlights) ? activeSite.highlights : [];
  const gallery = Array.isArray(activeSite.gallery_urls) ? activeSite.gallery_urls : [];

  async function submitApplication(e) {
    e.preventDefault();
    setApplyError('');
    setSubmitting(true);
    try {
      const res = await apiRequest(`/schools/${activeSite.id}/onboarding/apply`, {
        method: 'POST',
        body: JSON.stringify({
          applicantType: applyForm.applicantType,
          phone: applyForm.phone,
          email: applyForm.email || undefined,
          payload: {
            fullName: applyForm.fullName,
            dob: applyForm.dob,
            applyingClass: applyForm.className,
            guardianName: applyForm.guardianName,
          },
        }),
      });
      setApplyStatus(res?.data || null);
    } catch (err) {
      setApplyError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyApplicationOtp(e) {
    e.preventDefault();
    if (!applyStatus?.id) return;
    setApplyError('');
    setSubmitting(true);
    try {
      const res = await apiRequest(
        `/schools/${activeSite.id}/onboarding/${applyStatus.id}/verify-otp`,
        {
          method: 'POST',
          body: JSON.stringify({ otp: otpInput.trim() }),
        }
      );
      setApplyStatus({ ...applyStatus, ...(res?.data || {}), otpVerified: true });
    } catch (err) {
      setApplyError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const isEmbedVideo =
    activeSite.promo_video_url &&
    (activeSite.promo_video_url.includes('youtube.com/embed') ||
      activeSite.promo_video_url.includes('player.vimeo.com'));

  return (
    <div>
      <SeoHead
        title={`${activeSite.name} — Official School Website & Digital Portal`}
        description={
          activeSite.hero_subheading ||
          activeSite.tagline ||
          `${activeSite.name} (${activeSite.city}) official website, online admissions, and student-parent-teacher portal.`
        }
        keywords={`${activeSite.name}, ${activeSite.city} school, ${activeSite.board} school, ${activeSite.code}`}
        canonicalPath={`/s/${activeSite.slug}`}
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'EducationalOrganization',
          name: activeSite.name,
          description: activeSite.about_text || activeSite.tagline,
          email: activeSite.email || undefined,
          telephone: activeSite.phone || undefined,
          address: activeSite.address
            ? {
                '@type': 'PostalAddress',
                streetAddress: activeSite.address,
                addressLocality: activeSite.city,
                addressRegion: activeSite.state || 'India',
                addressCountry: 'IN',
              }
            : undefined,
        }}
      />
      <a href="#school-main" className="skip-link">
        Skip to content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <Link to={`/s/${activeSite.slug}`} className="brand-link">
            <span className="brand-mark">
              {activeSite.logo_url ? (
                <img src={activeSite.logo_url} alt={`${activeSite.name} logo`} />
              ) : (
                <School size={20} aria-hidden="true" />
              )}
            </span>
            <span>{activeSite.name}</span>
          </Link>

          <nav aria-label="School navigation">
            <ul className="nav-links">
              <li>
                <a href="#about">About</a>
              </li>
              {activeSite.promo_video_url && (
                <li>
                  <a href="#campus-video">Campus Tour</a>
                </li>
              )}
              {gallery.length > 0 && (
                <li>
                  <a href="#gallery">Gallery</a>
                </li>
              )}
              <li>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setApplyStatus(null);
                    setApplyError('');
                    applyDialogRef.current?.showModal();
                  }}
                >
                  Apply Admission
                </button>
              </li>
              <li>
                <Link to={`/s/${activeSite.slug}/login`} className="btn btn-primary btn-sm">
                  Portal Login
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <main id="school-main" tabIndex={-1}>
        <section className="hero-section">
          <div className="container hero-grid">
            <div>
              <span className="badge">
                {activeSite.board} • {activeSite.city} • Code: {activeSite.code}
              </span>
              <h1 style={{ fontSize: 'clamp(1.9rem, 4vw, 2.85rem)', margin: '0.75rem 0' }}>
                {activeSite.hero_heading || activeSite.name}
              </h1>
              <p style={{ fontSize: '1.05rem', color: 'var(--text-muted)', marginBottom: '1.4rem' }}>
                {activeSite.hero_subheading || activeSite.tagline}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <Link to={`/s/${activeSite.slug}/login`} className="btn btn-primary">
                  Login to {activeSite.code} Portal
                </Link>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => applyDialogRef.current?.showModal()}
                >
                  Online Admission Form
                </button>
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={15} aria-hidden="true" />
                Isolated school workspace — records belong strictly to {activeSite.name}.
              </p>
            </div>

            <div className="hero-media">
              {activeSite.hero_image_url ? (
                <img
                  src={activeSite.hero_image_url}
                  alt={`${activeSite.name} campus`}
                />
              ) : (
                <div
                  style={{
                    height: '100%',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#fff',
                    padding: '2rem',
                    textAlign: 'center',
                  }}
                >
                  <div>
                    <School size={48} aria-hidden="true" />
                    <p style={{ fontWeight: 700, marginTop: '0.75rem' }}>{activeSite.name}</p>
                    <p style={{ opacity: 0.85, fontSize: '0.9rem' }}>
                      Customize this hero image &amp; video from School Admin → Website Customizer
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {highlights.length > 0 && (
          <section className="container" style={{ paddingBlock: '2rem' }}>
            <div className="grid-auto">
              {highlights.map((h, i) => (
                <div key={i} className="card">
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{h.title}</div>
                  <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--brand-primary)' }}>
                    {h.value}
                  </div>
                  {h.caption && <div style={{ fontSize: '0.88rem' }}>{h.caption}</div>}
                </div>
              ))}
            </div>
          </section>
        )}

        <section id="about" className="container" style={{ paddingBlock: '2rem' }}>
          <div className="grid-auto">
            <article className="card">
              <h2 style={{ marginTop: 0 }}>{activeSite.about_heading || `About ${activeSite.name}`}</h2>
              <p style={{ color: 'var(--text-muted)', marginBottom: 0 }}>
                {activeSite.about_text ||
                  `${activeSite.name} provides a complete digital campus experience for students, parents, teachers, guards, and transport staff.`}
              </p>
            </article>
            {activeSite.principal_message && (
              <article className="card">
                <h2 style={{ marginTop: 0 }}>Principal&apos;s Message</h2>
                <blockquote style={{ margin: 0, fontStyle: 'italic', color: 'var(--text-muted)' }}>
                  &ldquo;{activeSite.principal_message}&rdquo;
                </blockquote>
              </article>
            )}
          </div>
        </section>

        {activeSite.promo_video_url && (
          <section id="campus-video" className="container" style={{ paddingBlock: '1.5rem' }}>
            <div className="card">
              <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <PlayCircle size={22} aria-hidden="true" /> Campus Video Tour
              </h2>
              {isEmbedVideo ? (
                <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden', borderRadius: 12 }}>
                  <iframe
                    src={activeSite.promo_video_url}
                    title={`${activeSite.name} Campus Video`}
                    allowFullScreen
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
                  />
                </div>
              ) : (
                <video
                  src={activeSite.promo_video_url}
                  controls
                  style={{ width: '100%', borderRadius: 12, maxHeight: 460 }}
                />
              )}
            </div>
          </section>
        )}

        {gallery.length > 0 && (
          <section id="gallery" className="container" style={{ paddingBlock: '1.5rem' }}>
            <h2>Campus Gallery</h2>
            <div className="grid-auto">
              {gallery.map((url, idx) => (
                <div key={idx} className="hero-media" style={{ aspectRatio: '4 / 3' }}>
                  <img
                    src={url}
                    alt={`${activeSite.name} campus view ${idx + 1}`}
                    loading="lazy"
                  />
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer style={{ borderTop: '1px solid var(--border-subtle)', background: '#fff', paddingBlock: '2rem', marginTop: '2rem' }}>
        <div className="container" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '1rem', alignItems: 'center' }}>
          <div>
            <strong>{activeSite.name}</strong>
            <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '1rem', marginTop: '0.35rem' }}>
              {activeSite.address && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={14} aria-hidden="true" /> {activeSite.address}
                </span>
              )}
              {activeSite.email && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Mail size={14} aria-hidden="true" /> {activeSite.email}
                </span>
              )}
              {activeSite.phone && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Phone size={14} aria-hidden="true" /> {activeSite.phone}
                </span>
              )}
            </div>
          </div>
          <Link to="/" className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} aria-hidden="true" /> All Schools Directory
          </Link>
        </div>
      </footer>

      <dialog ref={applyDialogRef} className="app-dialog" aria-labelledby="apply-title">
        <h2 id="apply-title" style={{ marginTop: 0 }}>
          Apply to {activeSite.name}
        </h2>
        {applyError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {applyError}
          </div>
        )}

        {!applyStatus ? (
          <form className="form-stack" onSubmit={submitApplication}>
            <div className="field">
              <label htmlFor="app-type">Application Type</label>
              <select
                id="app-type"
                value={applyForm.applicantType}
                onChange={(e) => setApplyForm({ ...applyForm, applicantType: e.target.value })}
              >
                <option value="student">Student Admission</option>
                <option value="teacher">Teacher Recruitment</option>
                <option value="staff">Staff / Guard / Driver</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="app-name">Applicant Full Name</label>
              <input
                id="app-name"
                required
                value={applyForm.fullName}
                onChange={(e) => setApplyForm({ ...applyForm, fullName: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="app-phone">Mobile Phone (+91...)</label>
              <input
                id="app-phone"
                required
                value={applyForm.phone}
                onChange={(e) => setApplyForm({ ...applyForm, phone: e.target.value })}
                placeholder="+919876543210"
              />
            </div>
            <div className="field">
              <label htmlFor="app-email">Email (optional)</label>
              <input
                id="app-email"
                type="email"
                value={applyForm.email}
                onChange={(e) => setApplyForm({ ...applyForm, email: e.target.value })}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => applyDialogRef.current?.close()}
              >
                Close
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Application'}
              </button>
            </div>
          </form>
        ) : (
          <div className="form-stack">
            <div className="alert alert-success" role="status">
              Application #{applyStatus.id} created (Status: <strong>{applyStatus.status}</strong>).
              {import.meta.env.DEV && applyStatus.devOtp && (
                <span>
                  {' '}
                  Dev OTP: <code>{applyStatus.devOtp}</code>
                </span>
              )}
            </div>
            {!applyStatus.otpVerified && (
              <form className="form-stack" onSubmit={verifyApplicationOtp}>
                <div className="field">
                  <label htmlFor="app-otp">Enter Verification OTP</label>
                  <input
                    id="app-otp"
                    required
                    inputMode="numeric"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  Verify OTP
                </button>
              </form>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => applyDialogRef.current?.close()}
            >
              Done
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
}
