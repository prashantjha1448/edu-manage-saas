import { useEffect } from 'react';

function upsertMeta(selector, attrName, attrValue, content) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Updates per-route SEO, OpenGraph, Twitter, Canonical, and JSON-LD (GEO/AIO/AEO) metadata.
 */
export default function SeoHead({
  title,
  description,
  keywords,
  canonicalPath,
  robots = 'index, follow',
  structuredData = null,
}) {
  useEffect(() => {
    if (title) {
      document.title = title;
      upsertMeta('meta[property="og:title"]', 'property', 'og:title', title);
      upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    }
    if (description) {
      upsertMeta('meta[name="description"]', 'name', 'description', description);
      upsertMeta('meta[property="og:description"]', 'property', 'og:description', description);
      upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', description);
    }
    if (keywords) {
      upsertMeta('meta[name="keywords"]', 'name', 'keywords', keywords);
    }
    if (robots) {
      upsertMeta('meta[name="robots"]', 'name', 'robots', robots);
    }

    const origin = window.location.origin;
    const canonicalHref = canonicalPath ? `${origin}${canonicalPath}` : window.location.href;
    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalHref);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);

    const scriptId = 'educampus-jsonld';
    let scriptEl = document.getElementById(scriptId);
    if (structuredData) {
      if (!scriptEl) {
        scriptEl = document.createElement('script');
        scriptEl.id = scriptId;
        scriptEl.type = 'application/ld+json';
        document.head.appendChild(scriptEl);
      }
      scriptEl.textContent = JSON.stringify(structuredData);
    } else if (scriptEl) {
      scriptEl.remove();
    }
  }, [title, description, keywords, canonicalPath, robots, structuredData]);

  return null;
}
