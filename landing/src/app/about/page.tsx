import { InfoPageShell } from "@/components/InfoPageShell";
import { DATA_CONTENT } from "@/config/Data_content";
import { buildMetadata } from "@/lib/seo";

const pageData = DATA_CONTENT.pages.about;

export const metadata = buildMetadata({
  title: pageData.seoTitle,
  description: pageData.seoDescription,
  path: "/about",
});

export default function AboutPage() {
  return (
    <InfoPageShell
      pageTitle="About"
      pagePath="/about"
      headline={pageData.headline}
      shortAnswer={pageData.shortAnswer}
      metaNote={`${DATA_CONTENT.legalEntityName} • ${DATA_CONTENT.officeAddress}`}
      sections={pageData.sections}
      faqs={pageData.faqs}
    />
  );
}
