import Link from "next/link";
import { DATA_CONTENT } from "@/config/Data_content";

export default function NotFound() {
  const { notFound } = DATA_CONTENT.pages;
  return (
    <main id="main" className="page-main">
      <div className="wrap">
        <div className="page-hero">
          <h1>{notFound.headline}</h1>
          <p className="lead">{notFound.description}</p>
          <div className="page-cta">
            <Link className="btn" href="/">
              {notFound.homeLinkLabel}
            </Link>
            <Link className="btn g" href={DATA_CONTENT.primaryCta.href}>
              {DATA_CONTENT.primaryCta.label}
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
