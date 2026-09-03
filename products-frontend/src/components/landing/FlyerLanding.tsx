import type { LandingPage } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import { Details, LandingFooter, Reviews, TrustStrip } from "./StaticBlocks";
import { FlyerForm } from "./FlyerForm";

/**
 * The `flyer` template — a Server Component, deliberately.
 *
 * Everything above the form is a stack of full-bleed marketing images, each
 * one a plain `<a href="#lp-order">`. That is the entire "tap any image → the
 * form" requirement, and it costs the browser a CSS anchor scroll — NOT ONE
 * LINE OF CLIENT JAVASCRIPT. No swipe gesture to discriminate from a tap, no
 * rAF loop watching scroll position, no variety engine: those all belong to
 * the `card` template's gallery, and this template has no gallery. Only
 * `FlyerForm` below crosses the client boundary, because a submit button
 * fundamentally has to.
 *
 * The images are edge-to-edge with no gap, radius or shadow between them —
 * "flyer" here is the whole design language, not a synonym for "photo": each
 * one is the merchant's own ad creative (headline, price, benefits, guarantee
 * already drawn into the image), stacked like a printed handout, not framed
 * like a product photo. The `card` template's rounded, shadowed gallery would
 * fight that look rather than support it.
 */
export function FlyerLanding({
  page,
  copy,
}: {
  page: LandingPage;
  copy: LandingCopy;
}) {
  const sku = page.skus.find((s) => s.inStock) ?? page.skus[0];

  return (
    <>
      {/* The images carry the page's real headline; this is here purely so
          the document still has a crawlable, accessible h1. */}
      <h1 className="sr-only">{page.title}</h1>

      <div className="lp-flyer-stack">
        {page.images.map((img, i) => (
          <a
            key={img.url}
            className="lp-flyer-shot"
            href="#lp-order"
            aria-label={`${img.alt} — ${copy.tapHint}`}
          >
            {/* Plain <img>, not SmartImg: SmartImg's skeleton-reveal is a
                client component, and this section's entire point is to stay
                server-rendered. Intrinsic width/height are set from the
                data so the stack never reflows while images arrive. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.url}
              alt={img.alt}
              width={img.width}
              height={img.height}
              loading={i === 0 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : undefined}
              decoding="async"
            />
          </a>
        ))}
      </div>

      <div className="lp-wrap lp-stack" style={{ paddingTop: 14 }}>
        <FlyerForm page={page} copy={copy} sku={sku} />
        {/* Off by default in the flyer fixture — the images already carry
            the pitch — but a merchant can switch any of these on without a
            different template, same flag contract as the card template.
            Card-wrapped here since, unlike the card template, there is no
            gallery card underneath for a bare `.lp-trust` strip to sit in. */}
        {page.flags.trust && page.trust.length > 0 ? (
          <div className="lp-card">
            <TrustStrip page={page} />
          </div>
        ) : null}
        <Reviews page={page} copy={copy} />
        <Details page={page} />
        <LandingFooter page={page} />
      </div>
    </>
  );
}
