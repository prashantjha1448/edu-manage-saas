import Link from "next/link";
import { DATA_CONTENT, type ContentSectionBlock, type FaqItem } from "@/config/Data_content";
import {
  buildBreadcrumbSchema,
  buildFaqSchema,
  JsonLd,
} from "@/lib/jsonld";

interface InfoPageShellProps {
  pageTitle: string;
  pagePath: string;
  headline: string;
  shortAnswer: string;
  metaNote?: string;
  sections: readonly ContentSectionBlock[];
  faqs?: readonly FaqItem[];
  showPrimaryCta?: boolean;
}

export function InfoPageShell({
  pageTitle,
  pagePath,
  headline,
  shortAnswer,
  metaNote,
  sections,
  faqs = [],
  showPrimaryCta = true,
}: InfoPageShellProps) {
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      buildBreadcrumbSchema([
        { name: DATA_CONTENT.brandName, path: "/" },
        { name: pageTitle, path: pagePath },
      ]),
      ...(faqs.length > 0 ? [buildFaqSchema(faqs)] : []),
    ],
  };

  return (
    <>
      <JsonLd data={graph} />
      <main id="main" className="page-main">
        <div className="wrap">
          <header className="page-hero">
            <h1>{headline}</h1>
            <p className="lead">{shortAnswer}</p>
            {metaNote && <p className="page-meta">{metaNote}</p>}
            {showPrimaryCta && (
              <div className="page-cta">
                <Link className="btn" href={DATA_CONTENT.primaryCta.href}>
                  {DATA_CONTENT.primaryCta.label}
                </Link>
              </div>
            )}
          </header>

          <div className="prose-stack">
            {sections.map((section) => (
              <section className="prose-card" key={section.heading}>
                <h2>{section.heading}</h2>
                {section.paragraphs.map((text, idx) => (
                  <p key={`${section.heading}-p-${idx}`}>{text}</p>
                ))}
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="prose-list">
                    {section.bullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            {faqs.length > 0 && (
              <section className="prose-card faq" style={{ maxWidth: "none", margin: 0 }}>
                <h2>Common questions</h2>
                {faqs.map((item) => (
                  <details key={item.question}>
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </section>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
