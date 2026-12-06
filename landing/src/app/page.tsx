import Link from "next/link";
import { siteConfig } from "@/config/site";
import { buildHomeGraphSchema, JsonLd } from "@/lib/jsonld";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "SchoolHub: School management, beautifully simple",
  description:
    "SchoolHub is a multi-school management platform. Run attendance, homework, results, fees and transport from one calm app on web and mobile.",
  path: "/",
  ogTitle: "SchoolHub: school management, beautifully simple",
  ogDescription:
    "Attendance, homework, results, fees and transport in one app for every school role.",
});

export default function HomePage() {
  return (
    <>
      <JsonLd data={buildHomeGraphSchema()} />
      <main id="main" className="l0-main">
        <section className="l0-hero" id="hero">
          <div className="wrap">
            <h1>School management, beautifully simple.</h1>
            <p className="lead">{siteConfig.shortAnswer}</p>
            <div className="cta">
              <Link className="btn" href={siteConfig.primaryCta.href}>
                {siteConfig.primaryCta.label}
              </Link>
              <Link className="btn g" href="#how">
                See how it works
              </Link>
            </div>
          </div>
        </section>

        <div className="wrap l0-bands">
          <section className="l0-band" id="how" aria-labelledby="how-heading">
            <h2 id="how-heading">Up and running in four steps.</h2>
            <p>
              Add your school, invite teachers, students, parents, guards and
              drivers, run daily operations, and keep everyone in sync across web
              and Android.
            </p>
          </section>

          <section className="l0-band" id="why" aria-labelledby="why-heading">
            <h2 id="why-heading">One app for the whole school.</h2>
            <p>
              Less paperwork, fewer phone calls, strict per-school data
              isolation, and instant role switching under one login.
            </p>
          </section>

          <section
            className="l0-band"
            id="partners"
            aria-labelledby="partners-heading"
          >
            <h2 id="partners-heading">Schools that run on {siteConfig.brandName}.</h2>
            <p>
              Partner school directory and motion showcase will render here in
              Stage L1.
            </p>
          </section>
        </div>
      </main>
    </>
  );
}
