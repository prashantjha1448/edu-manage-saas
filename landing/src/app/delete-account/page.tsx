import { InfoPageShell } from "@/components/InfoPageShell";
import { DATA_CONTENT } from "@/config/Data_content";
import { buildMetadata } from "@/lib/seo";

const pageData = DATA_CONTENT.pages.deleteAccount;

export const metadata = buildMetadata({
  title: pageData.seoTitle,
  description: pageData.seoDescription,
  path: "/delete-account",
});

export default function DeleteAccountPage() {
  return (
    <InfoPageShell
      pageTitle="Delete my account"
      pagePath="/delete-account"
      headline={pageData.headline}
      shortAnswer={pageData.shortAnswer}
      metaNote={`Privacy contact: ${DATA_CONTENT.privacyEmail}`}
      sections={pageData.sections}
      faqs={pageData.faqs}
      showPrimaryCta={false}
    />
  );
}
