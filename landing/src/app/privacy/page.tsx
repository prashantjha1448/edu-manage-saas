import { InfoPageShell } from "@/components/InfoPageShell";
import { DATA_CONTENT } from "@/config/Data_content";
import { buildMetadata } from "@/lib/seo";

const pageData = DATA_CONTENT.pages.privacy;

export const metadata = buildMetadata({
  title: pageData.seoTitle,
  description: pageData.seoDescription,
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <InfoPageShell
      pageTitle="Privacy policy"
      pagePath="/privacy"
      headline={pageData.headline}
      shortAnswer={pageData.shortAnswer}
      metaNote={`Effective date: ${pageData.effectiveDate}`}
      sections={pageData.sections}
      faqs={pageData.faqs}
      showPrimaryCta={false}
    />
  );
}
