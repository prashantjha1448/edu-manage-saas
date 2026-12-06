import { InfoPageShell } from "@/components/InfoPageShell";
import { DATA_CONTENT } from "@/config/Data_content";
import { buildMetadata } from "@/lib/seo";

const pageData = DATA_CONTENT.pages.terms;

export const metadata = buildMetadata({
  title: pageData.seoTitle,
  description: pageData.seoDescription,
  path: "/terms",
});

export default function TermsPage() {
  return (
    <InfoPageShell
      pageTitle="Terms of use"
      pagePath="/terms"
      headline={pageData.headline}
      shortAnswer={pageData.shortAnswer}
      metaNote={`Effective date: ${pageData.effectiveDate}`}
      sections={pageData.sections}
      faqs={pageData.faqs}
      showPrimaryCta={false}
    />
  );
}
