import Image from "next/image";
import Link from "next/link";
import { HomeMotion } from "@/components/HomeMotion";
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

const CHART_HEIGHTS = ["40%", "65%", "50%", "85%", "60%", "95%", "70%"] as const;

export default function HomePage() {
  const revealWords = siteConfig.benefits.revealStatement.trim().split(/\s+/);
  const { webAdminPreview, mobileAppPreview } = siteConfig.mediaSlots;

  return (
    <>
      <JsonLd data={buildHomeGraphSchema()} />
      <HomeMotion />

      <main id="main">
        {/* 1. What SchoolHub is + Vision Pro device stage */}
        <section className="hero" id="hero">
          <div className="hero-in">
            <h1>{siteConfig.hero.headline}</h1>
            <p className="lead">{siteConfig.hero.lead}</p>
            <div className="cta">
              <Link className="btn" href={siteConfig.primaryCta.href}>
                {siteConfig.primaryCta.label}
              </Link>
              <Link className="btn g" href={siteConfig.hero.secondaryCtaHref}>
                {siteConfig.hero.secondaryCtaLabel}
              </Link>
            </div>
          </div>

          <div className="device" aria-hidden="true">
            {webAdminPreview ? (
              <div className="win-media">
                <Image
                  src={webAdminPreview.src}
                  alt={webAdminPreview.alt}
                  width={webAdminPreview.width}
                  height={webAdminPreview.height}
                  priority
                />
              </div>
            ) : (
              <div className="win">
                <div className="sb">
                  <b />
                  <b />
                  <b />
                  <b />
                  <b />
                </div>
                <div className="mn">
                  <div className="t" />
                  <div className="st">
                    <i />
                    <i />
                    <i />
                  </div>
                  <div className="ch">
                    {CHART_HEIGHTS.map((height, idx) => (
                      <i key={idx} style={{ height }} />
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="phone">
              {mobileAppPreview ? (
                <Image
                  src={mobileAppPreview.src}
                  alt={mobileAppPreview.alt}
                  width={mobileAppPreview.width}
                  height={mobileAppPreview.height}
                />
              ) : (
                <>
                  <b style={{ width: "50%" }} />
                  <i />
                  <i />
                  <b />
                  <b style={{ width: "70%" }} />
                </>
              )}
            </div>
          </div>
        </section>

        {/* 2. Four easy steps pinned walkthrough */}
        <section id="how" aria-labelledby="how-t">
          <h2 className="how-h" id="how-t">
            {siteConfig.howItWorks.heading}
          </h2>
          <div className="sw">
            {siteConfig.howItWorks.steps.map((step) => (
              <div className="step" key={step.number}>
                <div className="num" aria-hidden="true">
                  {step.number}
                </div>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </div>
              </div>
            ))}
            <div className="bar" aria-hidden="true">
              <i />
            </div>
          </div>
        </section>

        {/* 3. Benefits statement + four benefit cards */}
        <section id="why">
          <div className="wrap">
            <p className="reveal">
              {revealWords.map((word, index) => (
                <span key={`${word}-${index}`}>
                  {word}
                  {index < revealWords.length - 1 ? "\u00A0" : ""}
                </span>
              ))}
            </p>
            <div className="cards">
              {siteConfig.benefits.cards.map((card) => (
                <article className="card" key={card.title}>
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Partner schools infinite marquee (placeholder tiles until real partners exist) */}
        <section id="partners">
          <div className="wrap">
            <h2>{siteConfig.partners.heading}</h2>
          </div>
          <div className="marq" aria-hidden="true">
            <div className="track" id="track">
              {siteConfig.partners.placeholders.map((partner) => (
                <div className="p" key={partner.id}>
                  <i>{partner.badge}</i>
                  <span>{partner.name}</span>
                </div>
              ))}
              {siteConfig.partners.placeholders.map((partner) => (
                <div className="p p-clone" key={`${partner.id}-clone`}>
                  <i>{partner.badge}</i>
                  <span>{partner.name}</span>
                </div>
              ))}
            </div>
          </div>
          <p className="sr">{siteConfig.partners.screenReaderSummary}</p>
        </section>
      </main>
    </>
  );
}
