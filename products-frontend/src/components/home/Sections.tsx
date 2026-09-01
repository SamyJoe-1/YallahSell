"use client";

/**
 * Homepage tile sections: categories, countries, collections.
 *
 * Shared grammar (header + tile grid), three distinct tile treatments:
 *  - Category: 1:1 cover, name always on a bottom scrim, "Explore" button
 *    rises on hover. Capped at FOUR columns at every width above the phone
 *    breakpoint — at five the covers shrank to the point where the category
 *    name was the only legible thing on them.
 *  - Country: square tile presenting the country's actual flag at its correct
 *    aspect ratio, with the name and a deliberately-rounded product count.
 *  - Collection: 1:1 cover with name + count on a floating chip.
 *
 * Every tile routes to its CANONICAL landing page (/category/…, /country/…,
 * /collection/…) rather than the equivalent /all-products?filter= URL. These
 * tiles are the primary internal link path into those pages: pointing them at
 * the query-string form would hand the crawler the non-canonical variant of
 * every page we actually want ranked.
 */
import { LocaleLink as Link } from "@/components/LocaleLink";
import { SmartImg } from "@/components/ui/SmartImg";
import { useI18n } from "@/lib/i18n";
import { categoryPath, countryPath, collectionPath } from "@/lib/facets";
import {
  formatCount,
  type CategoryTile,
  type CollectionTile,
  type CountryTile,
} from "@/lib/catalog";

function SectionHeader({
  title,
  sub,
  href,
  more,
}: {
  title: string;
  sub?: string;
  href?: string;
  more?: string;
}) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-xl font-bold tracking-tight sm:text-2xl">
          {title}
        </h2>
        {sub && <p className="mt-1 text-sm text-[var(--text-muted)]">{sub}</p>}
      </div>
      {href && more && (
        <Link
          href={href}
          className="shrink-0 rounded-full border border-[var(--border)] px-4 py-1.5 text-sm font-semibold text-primary-600 transition-colors hover:border-primary-300 hover:bg-primary-50 dark:text-primary-300 dark:hover:bg-primary-950/40"
        >
          {more} →
        </Link>
      )}
    </div>
  );
}

export function CategoriesSection({ items }: { items: CategoryTile[] }) {
  const { t } = useI18n();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="cats-title">
      <SectionHeader title={t("home.categoriesTitle")} sub={t("home.categoriesSub")} />
      {/* Hard cap of 4 columns — see the file header. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {items.map((c) => (
          <Link
            key={c.id}
            href={categoryPath(c)}
            className="group relative block aspect-square overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            {c.image ? (
              <SmartImg
                src={c.image}
                alt={c.name}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.06]"
              />
            ) : (
              <div className="h-full w-full bg-[image:var(--brand-grad)] opacity-80" />
            )}

            {/* Bottom scrim with the name — always visible.
                On hover the text has to clear the Explore button, but the
                scrim itself must NOT move: translating it slid the dark layer
                off the bottom edge and left a bright uncovered strip under the
                button. Growing the bottom padding instead lifts the text while
                the gradient stays welded to the bottom of the tile. */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 pt-12 transition-[padding] duration-300 group-hover:pb-12">
              <p className="cs-clamp-1 text-sm font-bold text-white drop-shadow">{c.name}</p>
              {/* Product-count line hidden for now — will be shown again later.
              <p className="text-[11px] text-white/70">
                {formatCount(c.productsCount, c.productsCountRounded, locale)}{" "}
                {t("home.products")}
              </p>
              */}
            </div>

            {/* Explore button — rises on hover */}
            <span className="pointer-events-none absolute inset-x-3 bottom-3 translate-y-3 rounded-full bg-white/95 py-1.5 text-center text-xs font-bold text-primary-700 opacity-0 shadow-[var(--shadow-md)] transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
              {t("home.explore")} →
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/**
 * Country tiles.
 *
 * Treatment is dictated by the artwork the owner actually supplied: the flags
 * in /public/flags are large WATERCOLOUR SPLATTER PAINTINGS on a white field,
 * with brush spray and drips that run right to the edge of the canvas.
 *
 * That rules out the obvious two options. `object-cover` crops the spatter into
 * a ragged blob and slices the charge off the flag; a small chip on a coloured
 * tile shows a white rectangle floating on brand blue, which reads as a broken
 * image. So the tile gives the painting what it was made for — a light field,
 * the whole canvas visible, and enough size to read as art rather than as an
 * icon. `object-contain` guarantees no country's flag is ever cropped.
 *
 * Consistency caveat: `libya.svg`, `iraq.svg` and `jordan.svg` are flat
 * geometric stand-ins (no painted originals were supplied for those three, and
 * no generative provider is configured to match the style). They are correct
 * but visibly cleaner than the other six. Replace them with painted versions
 * from the same source as the rest — same filenames, nothing else to change.
 */
export function CountriesSection({ items }: { items: CountryTile[] }) {
  const { t } = useI18n();
  if (items.length === 0) return null;

  const cardClass =
    "group relative block overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]";

  return (
    <section aria-labelledby="countries-title">
      <SectionHeader title={t("home.countriesTitle")} sub={t("home.countriesSub")} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        {items.map((c) => {
          const art = c.image ?? c.flagSvg;
          // A country with no live inventory is shown but not yet browsable:
          // rendered as a static tile (no link) with a "Coming soon" hint that
          // surfaces on hover. Gated strictly on productsCount === 0.
          const comingSoon = c.productsCount === 0;

          const inner = (
            <>
              {/* Light field: the paintings are on white, so the panel stays
                  near-white in BOTH themes. Tinting it for dark mode would put
                  a hard white rectangle inside a dark card. */}
              <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-white p-2">
                {art ? (
                  <SmartImg
                    src={art}
                    alt=""
                    className={`h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.06] ${
                      comingSoon ? "opacity-60 grayscale" : ""
                    }`}
                  />
                ) : (
                  <span className="font-display text-3xl font-bold uppercase text-primary-600">
                    {c.code}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 p-3">
                <span className="cs-clamp-1 text-sm font-semibold">{c.name}</span>
                {/* Product-count chip hidden for now — will be shown again later.
                <span className="shrink-0 rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-700 dark:bg-primary-950/50 dark:text-primary-300">
                  {formatCount(c.productsCount, c.productsCountRounded, locale)}
                </span>
                */}
              </div>

              {/* "Coming soon" hover hint — only on countries with no products. */}
              {comingSoon && (
                <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/40 opacity-0 backdrop-blur-[1px] transition-opacity duration-200 group-hover:opacity-100">
                  <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-primary-700 shadow-[var(--shadow-md)]">
                    {t("home.comingSoon")}
                  </span>
                </span>
              )}
            </>
          );

          if (comingSoon) {
            return (
              <div
                key={c.id}
                aria-disabled="true"
                title={t("home.comingSoon")}
                className={`${cardClass} cursor-not-allowed`}
              >
                {inner}
              </div>
            );
          }

          return (
            <Link
              key={c.id}
              href={countryPath(c)}
              className={`${cardClass} hover:-translate-y-1 hover:border-primary-300 hover:shadow-[var(--shadow-md)]`}
            >
              {inner}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function CollectionsSection({ items }: { items: CollectionTile[] }) {
  const { t, locale } = useI18n();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="collections-title">
      <SectionHeader title={t("home.collectionsTitle")} sub={t("home.collectionsSub")} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {items.map((c) => (
          <Link
            key={c.id}
            href={collectionPath(c)}
            className="group relative block aspect-square overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            {c.image ? (
              <SmartImg
                src={c.image}
                alt={c.name}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.07]"
              />
            ) : (
              <div className="h-full w-full bg-[image:var(--accent-grad)] opacity-80" />
            )}
            {/* Floating chip — name + count */}
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-white/90 px-3 py-2 shadow-[var(--shadow-md)] backdrop-blur-sm transition-transform duration-300 group-hover:-translate-y-1 dark:bg-neutral-900/85">
              <span className="cs-clamp-1 text-sm font-bold">{c.name}</span>
              <span className="shrink-0 text-[11px] font-semibold text-[var(--text-muted)]">
                {formatCount(c.productsCount, c.productsCountRounded, locale)}{" "}
                {t("home.products")}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
