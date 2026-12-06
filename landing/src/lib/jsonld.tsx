import { siteConfig, type FaqItem } from "@/config/site";

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export function buildOrganizationSchema() {
  return {
    "@type": "Organization",
    name: siteConfig.brandName,
    url: `${siteConfig.siteUrl}/`,
    email: siteConfig.contactEmail,
  };
}

export function buildWebSiteSchema() {
  return {
    "@type": "WebSite",
    name: siteConfig.brandName,
    url: `${siteConfig.siteUrl}/`,
  };
}

export function buildSoftwareApplicationSchema() {
  return {
    "@type": "SoftwareApplication",
    name: siteConfig.brandName,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web, Android",
    description:
      "Multi-school management platform for attendance, homework, results, fees and transport.",
  };
}

export function buildFaqSchema(faqs: readonly FaqItem[] = siteConfig.faqs) {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildBreadcrumbSchema(items: readonly BreadcrumbItem[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${siteConfig.siteUrl}${item.path.startsWith("/") ? item.path : `/${item.path}`}`,
    })),
  };
}

export function buildHomeGraphSchema() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      buildOrganizationSchema(),
      buildWebSiteSchema(),
      buildSoftwareApplicationSchema(),
      buildFaqSchema(siteConfig.faqs),
    ],
  };
}

/**
 * Renders JSON-LD safely as plain script text using React text children.
 * Escapes '<' to '\u003c' so embedded JSON can never prematurely close </script>.
 */
export function JsonLd({ data }: { data: unknown }) {
  const serialized = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json">{serialized}</script>;
}
