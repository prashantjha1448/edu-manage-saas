import Image from "next/image";
import Link from "next/link";
import { HomeMotion } from "@/components/HomeMotion";
import { DATA_CONTENT } from "@/config/Data_content";
import { buildHomeGraphSchema, JsonLd } from "@/lib/jsonld";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: DATA_CONTENT.seo.homeTitle,
  description: DATA_CONTENT.seo.homeDescription,
  path: "/",
  ogTitle: DATA_CONTENT.seo.ogTitle,
  ogDescription: DATA_CONTENT.seo.ogDescription,
});

const CHART_HEIGHTS = ["40%", "65%", "50%", "85%", "60%", "95%", "70%"] as const;

export default function HomePage() {
  const revealWords = DATA_CONTENT.benefits.revealStatement.trim().split(/\s+/);
  const { webAdminPreview, mobileAppPreview } = DATA_CONTENT.hero;

  return (
    <>
      <JsonLd data={buildHomeGraphSchema()} />
      <HomeMotion />

      <main id="main">
        {/* 1. What the application is + Vision Pro device stage */}
        <section className="hero" id="hero">
          <div className="hero-in">
            <h1>{DATA_CONTENT.hero.headline}</h1>
            <p className="lead">{DATA_CONTENT.hero.lead}</p>
            <div className="cta">
              <Link className="btn" href={DATA_CONTENT.primaryCta.href}>
                {DATA_CONTENT.primaryCta.label}
              </Link>
              <Link className="btn g" href={DATA_CONTENT.hero.secondaryCtaHref}>
                {DATA_CONTENT.hero.secondaryCtaLabel}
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
            {DATA_CONTENT.howItWorks.heading}
          </h2>
          <div className="sw">
            {DATA_CONTENT.howItWorks.steps.map((step) => (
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
              {DATA_CONTENT.benefits.cards.map((card) => (
                <article className="card" key={card.title}>
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Total clients & years of expertise above moving partner logos at the bottom */}
        <section id="partners">
          <div className="wrap">
            <h2>{DATA_CONTENT.partners.heading}</h2>

            <div className="partner-stats">
              {DATA_CONTENT.partners.stats.map((stat) => (
                <div className="stat-card" key={stat.id}>
                  <span className="stat-val">{stat.value}</span>
                  <span className="stat-label">{stat.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="marq" aria-hidden="true">
            <div className="track" id="track">
              {DATA_CONTENT.partners.items.map((partner) => (
                <div className="p" key={partner.id}>
                  {partner.logoUrl ? (
                    <Image
                      className="p-logo"
                      src={partner.logoUrl}
                      alt=""
                      width={32}
                      height={32}
                    />
                  ) : (
                    <i>{partner.badge}</i>
                  )}
                  <span>{partner.name}</span>
                </div>
              ))}
              {DATA_CONTENT.partners.items.map((partner) => (
                <div className="p p-clone" key={`${partner.id}-clone`}>
                  {partner.logoUrl ? (
                    <Image
                      className="p-logo"
                      src={partner.logoUrl}
                      alt=""
                      width={32}
                      height={32}
                    />
                  ) : (
                    <i>{partner.badge}</i>
                  )}
                  <span>{partner.name}</span>
                </div>
              ))}
            </div>
          </div>
          <p className="sr">{DATA_CONTENT.partners.screenReaderSummary}</p>
        </section>
      </main>
    </>
  );
}
