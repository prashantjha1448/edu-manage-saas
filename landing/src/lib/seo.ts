import type { Metadata } from "next";
import { siteConfig } from "@/config/site";

export interface BuildMetadataInput {
  title: string;
  description: string;
  path?: string;
  ogTitle?: string;
  ogDescription?: string;
  noIndex?: boolean;
}

/**
 * Builds Next.js route Metadata with strict title (< 60 chars target),
 * meta description (< 160 chars target), canonical URL, Open Graph,
 * Twitter Card, and en/hi hreflang alternates ready for /hi.
 */
export function buildMetadata({
  title,
  description,
  path = "/",
  ogTitle,
  ogDescription,
  noIndex = false,
}: BuildMetadataInput): Metadata {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const canonicalUrl = `${siteConfig.siteUrl}${normalizedPath}`;
  const hiPath = normalizedPath === "/" ? "/hi" : `/hi${normalizedPath}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: canonicalUrl,
        hi: `${siteConfig.siteUrl}${hiPath}`,
        "x-default": canonicalUrl,
      },
    },
    openGraph: {
      type: "website",
      siteName: siteConfig.brandName,
      title: ogTitle ?? title,
      description: ogDescription ?? description,
      url: canonicalUrl,
      locale: "en_US",
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle ?? title,
      description: ogDescription ?? description,
    },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}
