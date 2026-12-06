import { DemoForm } from "@/components/DemoForm";
import { DATA_CONTENT } from "@/config/Data_content";
import { buildBreadcrumbSchema, buildFaqSchema, JsonLd } from "@/lib/jsonld";
import { buildMetadata } from "@/lib/seo";

const pageData = DATA_CONTENT.pages.contact;

export const metadata = buildMetadata({
  title: pageData.seoTitle,
  description: pageData.seoDescription,
  path: "/contact",
});

export default function ContactPage() {
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      buildBreadcrumbSchema([
        { name: DATA_CONTENT.brandName, path: "/" },
        { name: "Contact", path: "/contact" },
      ]),
      buildFaqSchema(pageData.faqs),
    ],
  };

  return (
    <>
      <JsonLd data={graph} />
      <main id="main" className="page-main">
        <div className="wrap">
          <header className="page-hero">
            <h1>{pageData.headline}</h1>
            <p className="lead">{pageData.shortAnswer}</p>
            <p className="page-meta">
              Direct email:{" "}
              <a href={`mailto:${DATA_CONTENT.contactEmail}`} style={{ color: "var(--blue)" }}>
                {DATA_CONTENT.contactEmail}
              </a>{" "}
              • {pageData.responseTimeNote}
            </p>
          </header>

          <div className="contact-grid">
            <section className="prose-card" aria-labelledby="demo-form-heading">
              <h2 id="demo-form-heading">School details</h2>
              <p style={{ marginBottom: 24 }}>
                Share your school’s information below. Nothing entered here is saved in browser storage.
              </p>
              <DemoForm />
            </section>

            <section className="prose-card faq" style={{ maxWidth: "none", margin: 0 }}>
              <h2>Common questions</h2>
              {pageData.faqs.map((item) => (
                <details key={item.question}>
                  <summary>{item.question}</summary>
                  <p>{item.answer}</p>
                </details>
              ))}
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
