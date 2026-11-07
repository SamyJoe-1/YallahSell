import Link from "next/link";

/**
 * Black Friday side banners (533×1998 artwork, shown 160×600) for the public
 * home. Pinned in the gutters either side of the 76rem `.mk-container`, so they
 * never touch the page layout; below 1600px there is no gutter and they are
 * replaced by the wide mobile strip (1419×373) in the page flow. Decorative
 * links, hence `loading="lazy"` and no preload.
 */
const GUTTER = "calc(50% - 38rem - 10rem)"; // half container + rail width (10rem) + gap (1rem)

export function SideBanners() {
  return (
    <>
      {(["left", "right"] as const).map((side) => (
        <aside
          key={side}
          aria-label="Promotion"
          className="fixed top-28 z-10 hidden w-40 min-[1600px]:block"
          style={side === "left" ? { left: GUTTER } : { right: GUTTER }}
        >
          <Link href="/services/dropshipping" draggable={false}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/banners/black-friday-side.jpg"
              alt="Black Friday. More products. More savings."
              width={160}
              height={600}
              loading="lazy"
              className="h-auto w-40 rounded-xl shadow-lg"
              draggable={false}
            />
          </Link>
        </aside>
      ))}
    </>
  );
}

/**
 * Wide Black Friday strip (1419×373) for windows with no gutter for the side
 * rails. Rendered INSIDE the hero <section> as its first row — full-bleed,
 * square-edged, flush with the header — so it reads as part of the hero rather
 * than a card floating above it.
 */
export function HeroStrip() {
  return (
    <div className="mk-container pt-4 min-[1600px]:hidden">
      <Link href="/services/dropshipping" draggable={false} className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/banners/black-friday-side-mobile.jpg"
          alt="Black Friday. More products. More savings."
          width={1419}
          height={373}
          className="block h-auto w-full rounded-lg"
          draggable={false}
        />
      </Link>
    </div>
  );
}
