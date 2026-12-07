import { useEffect, useState } from 'react';
import { ExternalLink, Palette, Save } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useTenant } from '../context/TenantContext.jsx';
import CloudinaryUploadField from './admin/CloudinaryUploadField.jsx';

export default function WebsiteCustomizerPanel({ schoolId }) {
  const { activeSite, setActiveSite } = useTenant();
  const [form, setForm] = useState({
    slug: '',
    customDomain: '',
    tagline: '',
    board: 'CBSE',
    city: 'Katihar',
    address: '',
    logoUrl: '',
    primaryColor: '#1d4ed8',
    accentColor: '#0f172a',
    heroHeading: '',
    heroSubheading: '',
    heroImageUrl: '',
    promoVideoUrl: '',
    aboutHeading: '',
    aboutText: '',
    principalMessage: '',
    galleryUrls: [],
  });
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ type: '', message: '' });

  useEffect(() => {
    if (!activeSite || activeSite.id !== schoolId) return;
    setForm({
      slug: activeSite.slug || '',
      customDomain: activeSite.custom_domain || '',
      tagline: activeSite.tagline || '',
      board: activeSite.board || 'CBSE',
      city: activeSite.city || 'Katihar',
      address: activeSite.address || '',
      logoUrl: activeSite.logo_url || '',
      primaryColor: activeSite.primary_color || '#1d4ed8',
      accentColor: activeSite.accent_color || '#0f172a',
      heroHeading: activeSite.hero_heading || '',
      heroSubheading: activeSite.hero_subheading || '',
      heroImageUrl: activeSite.hero_image_url || '',
      promoVideoUrl: activeSite.promo_video_url || '',
      aboutHeading: activeSite.about_heading || '',
      aboutText: activeSite.about_text || '',
      principalMessage: activeSite.principal_message || '',
      galleryUrls: Array.isArray(activeSite.gallery_urls) ? activeSite.gallery_urls : [],
    });
  }, [activeSite, schoolId]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setStatus({ type: '', message: '' });
    try {
      const galleryUrls = Array.isArray(form.galleryUrls) ? form.galleryUrls : [];

      const res = await apiRequest(`/schools/${schoolId}/branding`, {
        method: 'PATCH',
        body: JSON.stringify({
          slug: form.slug || undefined,
          customDomain: form.customDomain,
          tagline: form.tagline,
          board: form.board,
          city: form.city,
          address: form.address,
          logoUrl: form.logoUrl,
          primaryColor: form.primaryColor,
          accentColor: form.accentColor,
          heroHeading: form.heroHeading,
          heroSubheading: form.heroSubheading,
          heroImageUrl: form.heroImageUrl,
          promoVideoUrl: form.promoVideoUrl,
          aboutHeading: form.aboutHeading,
          aboutText: form.aboutText,
          principalMessage: form.principalMessage,
          galleryUrls,
        }),
      });
      if (res?.data) {
        setActiveSite(res.data);
      }
      setStatus({
        type: 'success',
        message: 'School website customization saved! Public landing page updated.',
      });
    } catch (err) {
      setStatus({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="customizer-heading">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
        <div>
          <h2 id="customizer-heading" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Palette size={22} aria-hidden="true" /> White-Label Website Customizer
          </h2>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)' }}>
            Customize every heading, image, video, bio, and color strictly for{' '}
            <strong>{activeSite?.name || `School #${schoolId}`}</strong>.
          </p>
        </div>
        {activeSite?.slug && (
          <a
            href={`/s/${activeSite.slug}`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary btn-sm"
          >
            Preview Public Site <ExternalLink size={14} aria-hidden="true" />
          </a>
        )}
      </div>

      {status.message && (
        <div
          className={`alert ${status.type === 'error' ? 'alert-error' : 'alert-success'}`}
          role="status"
          style={{ marginBottom: '1rem' }}
        >
          {status.message}
        </div>
      )}

      <form className="card form-stack" onSubmit={handleSave}>
        <div className="grid-auto">
          <div className="field">
            <label htmlFor="brand-slug">Website URL Slug</label>
            <input
              id="brand-slug"
              required
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })}
            />
          </div>
          <div className="field">
            <label htmlFor="brand-domain">Custom Domain (optional)</label>
            <input
              id="brand-domain"
              value={form.customDomain}
              onChange={(e) => setForm({ ...form, customDomain: e.target.value.toLowerCase() })}
              placeholder="e.g. dpskatihar.com"
            />
          </div>
          <div className="field">
            <label htmlFor="brand-primary">Primary Theme Color</label>
            <input
              id="brand-primary"
              type="color"
              value={form.primaryColor}
              onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="brand-accent">Accent Dark Color</label>
            <input
              id="brand-accent"
              type="color"
              value={form.accentColor}
              onChange={(e) => setForm({ ...form, accentColor: e.target.value })}
            />
          </div>
        </div>

        <div className="grid-auto">
          <div className="field">
            <label htmlFor="brand-heading">Hero Main Heading</label>
            <input
              id="brand-heading"
              value={form.heroHeading}
              onChange={(e) => setForm({ ...form, heroHeading: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="brand-tagline">Tagline</label>
            <input
              id="brand-tagline"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="brand-sub">Hero Subheading / Intro Text</label>
          <textarea
            id="brand-sub"
            rows={2}
            value={form.heroSubheading}
            onChange={(e) => setForm({ ...form, heroSubheading: e.target.value })}
          />
        </div>

        <div className="grid-auto">
          <CloudinaryUploadField
            schoolId={schoolId}
            folder="branding"
            label="School Logo"
            valueUrl={form.logoUrl}
            publicId={form.logoPublicId || ''}
            onChange={({ publicId, url }) => setForm({ ...form, logoPublicId: publicId, logoUrl: url })}
          />
          <CloudinaryUploadField
            schoolId={schoolId}
            folder="branding"
            label="Hero Banner Image"
            valueUrl={form.heroImageUrl}
            publicId={form.heroImagePublicId || ''}
            onChange={({ publicId, url }) => setForm({ ...form, heroImagePublicId: publicId, heroImageUrl: url })}
          />
          <div className="field">
            <label htmlFor="brand-video">Campus Video URL (YouTube embed or MP4)</label>
            <input
              id="brand-video"
              type="url"
              value={form.promoVideoUrl}
              onChange={(e) => setForm({ ...form, promoVideoUrl: e.target.value })}
              placeholder="https://www.youtube.com/embed/..."
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="brand-about-h">About Section Heading</label>
          <input
            id="brand-about-h"
            value={form.aboutHeading}
            onChange={(e) => setForm({ ...form, aboutHeading: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="brand-about-t">About / Bio Text</label>
          <textarea
            id="brand-about-t"
            rows={3}
            value={form.aboutText}
            onChange={(e) => setForm({ ...form, aboutText: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="brand-principal">Principal&apos;s Message</label>
          <textarea
            id="brand-principal"
            rows={2}
            value={form.principalMessage}
            onChange={(e) => setForm({ ...form, principalMessage: e.target.value })}
          />
        </div>

        <div className="field">
          <CloudinaryUploadField
            schoolId={schoolId}
            folder="branding"
            label="Campus Gallery Images"
            onChange={({ url }) => {
              if (!url) return;
              setForm((prev) => ({ ...prev, galleryUrls: [...(prev.galleryUrls || []), url] }));
            }}
          />
          {Array.isArray(form.galleryUrls) && form.galleryUrls.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
              {form.galleryUrls.map((gUrl, idx) => (
                <div key={`${gUrl}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid #cbd5e1', borderRadius: 8, padding: '0.25rem 0.4rem' }}>
                  <img src={gUrl} alt="" style={{ width: 40, height: 28, objectFit: 'cover', borderRadius: 4 }} />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setForm((prev) => ({ ...prev, galleryUrls: prev.galleryUrls.filter((_, i) => i !== idx) }))}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} aria-hidden="true" />
            {saving ? 'Saving Website...' : 'Save School Website'}
          </button>
        </div>
      </form>
    </section>
  );
}
