import { useEffect, useState } from 'react';
import { ExternalLink, Globe, Save, Trash2 } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { SectionHeader, StatusPill } from './AdminUiPrimitives.jsx';
import CloudinaryUploadField from './CloudinaryUploadField.jsx';

export default function Phase11WebsiteCms({ schoolId }) {
  const { pushToast } = useToast();
  const cmsQ = useAdminQuery(() => adminErpApi.getCmsSite(schoolId), [schoolId]);
  const [siteForm, setSiteForm] = useState({
    isPublished: true,
    heroHeading: '',
    heroSubheading: '',
    logoUrl: '',
    logoPublicId: '',
    heroImageUrl: '',
    heroImagePublicId: '',
    promoVideoUrl: '',
    primaryColor: '#0071e3',
    contactEmail: '',
    contactPhone: '',
    aboutText: '',
    galleryUrls: [],
  });
  const [pageForm, setPageForm] = useState({ slug: '', title: '', content: '', isPublished: true });

  useEffect(() => {
    const s = cmsQ.data?.site;
    if (!s) return;
    setSiteForm({
      isPublished: s.is_published ?? true,
      heroHeading: s.hero_heading || '',
      heroSubheading: s.hero_subheading || '',
      logoUrl: s.logo_url || '',
      logoPublicId: s.logo_public_id || '',
      heroImageUrl: s.hero_image_url || '',
      heroImagePublicId: s.hero_image_public_id || '',
      promoVideoUrl: s.promo_video_url || '',
      primaryColor: s.primary_color || '#0071e3',
      contactEmail: s.contact_email || '',
      contactPhone: s.contact_phone || '',
      aboutText: s.about_text || '',
      galleryUrls: Array.isArray(s.gallery_urls) ? s.gallery_urls : [],
    });
  }, [cmsQ.data]);

  async function saveSite(e) {
    e.preventDefault();
    try {
      await adminErpApi.updateCmsSite(schoolId, {
        isPublished: siteForm.isPublished,
        heroHeading: siteForm.heroHeading,
        heroSubheading: siteForm.heroSubheading,
        logoUrl: siteForm.logoUrl || null,
        logoPublicId: siteForm.logoPublicId || null,
        heroImageUrl: siteForm.heroImageUrl || null,
        heroImagePublicId: siteForm.heroImagePublicId || null,
        promoVideoUrl: siteForm.promoVideoUrl || null,
        primaryColor: siteForm.primaryColor,
        contactEmail: siteForm.contactEmail || null,
        contactPhone: siteForm.contactPhone || null,
        aboutText: siteForm.aboutText || null,
        galleryUrls: siteForm.galleryUrls,
      });
      pushToast('School website CMS updated!');
      await cmsQ.reload();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function savePage(e) {
    e.preventDefault();
    try {
      await adminErpApi.upsertCmsPage(schoolId, pageForm);
      pushToast('CMS page saved.');
      setPageForm({ slug: '', title: '', content: '', isPublished: true });
      await cmsQ.reload();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  const slug = cmsQ.data?.site?.slug;

  return (
    <div>
      <SectionHeader
        title="School Website CMS"
        subtitle="Upload school logo, banners & gallery assets directly to Cloudinary, manage pages, and toggle publish status."
        actions={
          slug && (
            <a href={`/s/${slug}`} target="_blank" rel="noreferrer" className="apple-btn apple-btn-ghost">
              <ExternalLink size={14} aria-hidden="true" /> Open Live Site (/s/{slug})
            </a>
          )
        }
      />

      <div className="apple-grid-2">
        <form className="apple-card" style={{ display: 'grid', gap: '0.75rem' }} onSubmit={saveSite}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Globe size={16} aria-hidden="true" /> Public Site Branding</strong>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.86rem', fontWeight: 600 }}>
              <input type="checkbox" checked={siteForm.isPublished} onChange={(e) => setSiteForm({ ...siteForm, isPublished: e.target.checked })} />
              Published
            </label>
          </div>
          <div className="apple-field"><label>Hero Heading</label><input className="apple-input" value={siteForm.heroHeading} onChange={(e) => setSiteForm({ ...siteForm, heroHeading: e.target.value })} /></div>
          <div className="apple-field"><label>Hero Subheading</label><input className="apple-input" value={siteForm.heroSubheading} onChange={(e) => setSiteForm({ ...siteForm, heroSubheading: e.target.value })} /></div>

          <div className="apple-form-grid">
            <CloudinaryUploadField
              schoolId={schoolId}
              folder="branding"
              label="School Logo"
              valueUrl={siteForm.logoUrl}
              publicId={siteForm.logoPublicId}
              onChange={({ publicId, url }) => setSiteForm({ ...siteForm, logoPublicId: publicId, logoUrl: url })}
            />
            <CloudinaryUploadField
              schoolId={schoolId}
              folder="branding"
              label="Hero Banner Image"
              valueUrl={siteForm.heroImageUrl}
              publicId={siteForm.heroImagePublicId}
              onChange={({ publicId, url }) => setSiteForm({ ...siteForm, heroImagePublicId: publicId, heroImageUrl: url })}
            />
            <div className="apple-field"><label>Brand Color</label><input type="color" className="apple-input" value={siteForm.primaryColor} onChange={(e) => setSiteForm({ ...siteForm, primaryColor: e.target.value })} /></div>
            <div className="apple-field"><label>Promo Video URL (Embed)</label><input className="apple-input" value={siteForm.promoVideoUrl} onChange={(e) => setSiteForm({ ...siteForm, promoVideoUrl: e.target.value })} /></div>
          </div>

          <div className="apple-field"><label>About School</label><textarea className="apple-textarea" value={siteForm.aboutText} onChange={(e) => setSiteForm({ ...siteForm, aboutText: e.target.value })} /></div>

          <div>
            <CloudinaryUploadField
              schoolId={schoolId}
              folder="branding"
              label="Add Campus Gallery Photo"
              valueUrl=""
              publicId=""
              onChange={({ url }) => {
                if (url) {
                  setSiteForm((prev) => ({ ...prev, galleryUrls: [...prev.galleryUrls, url] }));
                }
              }}
            />
            {siteForm.galleryUrls.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                {siteForm.galleryUrls.map((gUrl, idx) => (
                  <div key={`${gUrl}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.25rem 0.5rem', borderRadius: 8, background: 'var(--apple-surface-muted)' }}>
                    <img src={gUrl} alt="" style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover' }} />
                    <button
                      type="button"
                      className="apple-btn apple-btn-ghost apple-btn-sm"
                      onClick={() => setSiteForm((prev) => ({ ...prev, galleryUrls: prev.galleryUrls.filter((_, i) => i !== idx) }))}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button type="submit" className="apple-btn apple-btn-primary"><Save size={14} aria-hidden="true" /> Save &amp; Publish Site</button>
        </form>

        <div style={{ display: 'grid', gap: '1rem', alignContent: 'start' }}>
          <form className="apple-card" style={{ display: 'grid', gap: '0.75rem' }} onSubmit={savePage}>
            <strong>Create / Update CMS Text Page</strong>
            <div className="apple-form-grid">
              <div className="apple-field"><label>Slug</label><input className="apple-input" required value={pageForm.slug} onChange={(e) => setPageForm({ ...pageForm, slug: e.target.value.toLowerCase() })} placeholder="admissions-policy" /></div>
              <div className="apple-field"><label>Page Title</label><input className="apple-input" required value={pageForm.title} onChange={(e) => setPageForm({ ...pageForm, title: e.target.value })} /></div>
            </div>
            <div className="apple-field"><label>Page Content</label><textarea className="apple-textarea" required value={pageForm.content} onChange={(e) => setPageForm({ ...pageForm, content: e.target.value })} /></div>
            <button type="submit" className="apple-btn apple-btn-primary">Save Text Page</button>
          </form>

          <div className="apple-card">
            <strong>Custom Pages ({(cmsQ.data?.pages || []).length})</strong>
            <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.6rem' }}>
              {(cmsQ.data?.pages || []).map((p) => (
                <div key={p.id} style={{ padding: '0.6rem 0.75rem', borderRadius: 10, background: 'var(--apple-surface-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{p.title}</strong> <code>/{p.slug}</code>
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <StatusPill status={p.is_published ? 'published' : 'draft'} />
                    <button
                      type="button"
                      className="apple-btn apple-btn-ghost apple-btn-sm"
                      onClick={async () => {
                        await adminErpApi.deleteCmsPage(schoolId, p.id);
                        pushToast('Page deleted.');
                        await cmsQ.reload();
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
