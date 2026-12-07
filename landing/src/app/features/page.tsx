import { InfoPageShell } from "@/components/InfoPageShell";
import { DATA_CONTENT } from "@/config/Data_content";
import { buildMetadata } from "@/lib/seo";

const pageData = DATA_CONTENT.pages.features;

export const metadata = buildMetadata({
  title: pageData.seoTitle,
  description: pageData.seoDescription,
  path: "/features",
});

export default function FeaturesPage() {
  return (
    <InfoPageShell
      pageTitle="Features"
      pagePath="/features"
      headline={pageData.headline}
      shortAnswer={pageData.shortAnswer}
      sections={pageData.sections}
      faqs={pageData.faqs}
    />
  );
}
