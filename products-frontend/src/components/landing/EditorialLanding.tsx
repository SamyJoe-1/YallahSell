import { Amiri } from "next/font/google";
import type { LandingPage } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import { Details, Reviews, sanitizeLandingHtml } from "./StaticBlocks";
import { EditorialBuy } from "./EditorialBuy";

/**
 * Amiri — a classical naskh, and the single biggest reason this template
 * reads as a perfume house rather than a marketplace listing.
 *
 * Loaded HERE rather than in the root layout on purpose: `next/font` scopes
 * the request to the route that actually renders this component, so the
 * storefront and the other two landing templates never pay for a face they
 * do not set a single word in. Tajawal (already global) stays underneath it
 * for UI — labels, buttons, the form — because a naskh display face at 13px
 * in an input is unreadable.
 */
const amiri = Amiri({
  variable: "--font-amiri",
  subsets: ["arabic", "latin"],
  weight: ["400", "700"],
  display: "swap",
});

/**
 * The `editorial` template — a Server Component.
 *
 * Structure is a printed lookbook: full-bleed images and alternating colour
 * FIELDS, never cards. Nothing here floats on a shadow, nothing has a
 * radius, and there is no discount flag anywhere — on an 890-riyal oud a
 * "SAVE 50%" badge reads as counterfeit, and the whole point of this
 * template is to serve the price bracket the other two would destroy.
 *
 * Only `EditorialBuy` crosses the client boundary. The note pyramid, story
 * and fact rows below are passed into it as `middle` so they sit between the
 * price and the form while still costing zero JavaScript.
 */
export function EditorialLanding({
  page,
  copy,
}: {
  page: LandingPage;
  copy: LandingCopy;
}) {
  const ed = page.editorial;

  const middle = (
    <>
      {/* Second shot — the coffret, on its own sand field. */}
      {page.images[1] ? (
        <a className="lp-ed-shot" href="#lp-order" aria-label={`${page.images[1].alt} — ${copy.tapHint}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={page.images[1].url}
            alt={page.images[1].alt}
            width={page.images[1].width}
            height={page.images[1].height}
            loading="lazy"
            decoding="async"
          />
        </a>
      ) : null}

      {/*
        The note pyramid. Three tiers is not decoration — top/heart/base is
        how a fragrance is actually built and how anyone who buys at this
        price reads one, so the structure carries real information rather
        than numbering things for the look of it.
      */}
      {ed && ed.tiers.length > 0 ? (
        <section className="lp-ed-field" data-ground="sand">
          <div className="lp-ed-inner">
            <p className="lp-ed-eyebrow" style={{ color: "#8a6c18" }}>
              الهرم العطري
            </p>
            <dl style={{ margin: 0 }}>
              {ed.tiers.map((t) => (
                <div className="lp-ed-tier" key={t.label}>
                  <dt>{t.label}</dt>
                  <dd>{t.values.join(" · ")}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ) : null}

      {ed?.story ? (
        <section className="lp-ed-field" data-ground="ink2">
          <div className="lp-ed-inner">
            <div className="lp-ed-rule" />
            <p className="lp-ed-lede">{ed.story}</p>
          </div>
        </section>
      ) : null}

      {/* Third shot — the engraved cap, on clay. */}
      {page.images[2] ? (
        <a className="lp-ed-shot" href="#lp-order" aria-label={`${page.images[2].alt} — ${copy.tapHint}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={page.images[2].url}
            alt={page.images[2].alt}
            width={page.images[2].width}
            height={page.images[2].height}
            loading="lazy"
            decoding="async"
          />
        </a>
      ) : null}

      {ed && ed.facts.length > 0 ? (
        <section className="lp-ed-field" data-ground="ink">
          <div className="lp-ed-inner">
            <dl style={{ margin: 0 }}>
              {ed.facts.map((f) => (
                <div className="lp-ed-fact" key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ) : null}
    </>
  );

  return (
    <div className={amiri.variable}>
      {/* Hero shot, full bleed, no frame. */}
      {page.images[0] ? (
        <a className="lp-ed-shot" href="#lp-order" aria-label={`${page.images[0].alt} — ${copy.tapHint}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={page.images[0].url}
            alt={page.images[0].alt}
            width={page.images[0].width}
            height={page.images[0].height}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        </a>
      ) : null}

      {/* Type-led masthead: the title is the hero, the photo is its ground. */}
      <section className="lp-ed-field" data-ground="ink" style={{ paddingBottom: 8 }}>
        <div className="lp-ed-inner">
          {ed?.eyebrow ? <p className="lp-ed-eyebrow">{ed.eyebrow}</p> : null}
          <h1 className="lp-ed-title">{page.title}</h1>
          <div className="lp-ed-rule" />
        </div>
      </section>

      <EditorialBuy page={page} copy={copy} middle={middle} />

      {/* Optional blocks — off in this fixture, still honoured if switched on. */}
      <div className="lp-ed-field" data-ground="ink" style={{ paddingTop: 0 }}>
        <div className="lp-ed-inner">
          <Reviews page={page} copy={copy} />
          <Details page={page} />
        </div>
      </div>

      {/* Same allow-list as every other merchant string on the platform —
          the sanitiser is shared, only the wrapper differs. */}
      <footer
        className="lp-ed-footer"
        dangerouslySetInnerHTML={{ __html: sanitizeLandingHtml(page.footerHtml) }}
      />
    </div>
  );
}
