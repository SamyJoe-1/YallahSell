import Link from "next/link";

/**
 * Campaign side banners (533×1998 artwork, shown 160×600; per side + locale) for the public
 * home. Pinned in the gutters either side of the 76rem `.mk-container`, so they
 * never touch the page layout; below 1600px there is no gutter and they are
 * replaced by the wide mobile strip (1419×373) in the page flow. Decorative
 * links, hence `loading="lazy"` and no preload.
 */
const CATALOG = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";
const catalogHref = (locale: "en" | "ar") =>
  `${CATALOG}${locale === "ar" ? "/ar" : ""}/all-products`;

const GUTTER = "calc(50% - 38rem - 10rem)"; // half container + rail width (10rem) + gap (1rem)

const ALT = {
  en: "YallahSell New Year offers. More products. More selling opportunities.",
  ar: "عروض رأس السنة من يلا سيل. منتجات أكثر. فرص بيع أكبر.",
} as const;

export function SideBanners({ locale = "en" }: { locale?: "en" | "ar" }) {
  return (
    <>
      {(["left", "right"] as const).map((side) => (
        <div
          key={side}
          className="pointer-events-none absolute inset-y-0 z-10 hidden w-40 min-[1600px]:block"
          style={side === "left" ? { left: GUTTER } : { right: GUTTER }}
        >
        <aside aria-label="Promotion" className="pointer-events-auto sticky top-28">
          <Link href={catalogHref(locale)} draggable={false}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/banners/new-year-side-${side}-${locale}.jpg`}
              alt={ALT[locale]}
              width={160}
              height={600}
              loading="lazy"
              className="h-auto w-40 rounded-xl shadow-lg"
              draggable={false}
            />
          </Link>
        </aside>
        </div>
      ))}
    </>
  );
}

/**
 * Wide campaign strip (1419×373, per locale) for windows with no gutter for the side
 * rails. Rendered INSIDE the hero <section> as its first row — full-bleed,
 * square-edged, flush with the header — so it reads as part of the hero rather
 * than a card floating above it.
 */
export function HeroStrip({ locale = "en" }: { locale?: "en" | "ar" }) {
  return (
    <div className="mk-container pt-4 min-[1600px]:hidden">
      <Link href={catalogHref(locale)} draggable={false} className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/banners/new-year-strip-${locale}.jpg`}
          alt={ALT[locale]}
          width={1419}
          height={373}
          className="block h-auto w-full rounded-lg"
          draggable={false}
        />
      </Link>
    </div>
  );
}
