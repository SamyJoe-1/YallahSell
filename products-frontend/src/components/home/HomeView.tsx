"use client";

/**
 * Homepage composition. Server renders it with the English document (the SEO
 * baseline a crawler sees is full content); if the visitor's stored locale
 * differs, this component refetches the same warmed document in their language
 * and swaps — one extra Redis-backed GET, no layout shift.
 *
 * Section order = the marketing narrative, exactly as specified:
 *   hero banners → Top Selling (glide rail) → Limited (priced, urgency)
 *   → categories → countries → collections
 *
 * Rails come pre-assembled from the API and their order/existence is
 * admin-configurable (AppSetting `catalog.sections`), not hardcoded here. By
 * convention the FIRST rail is the marquee; every rail after it renders as a
 * priced grid.
 */
import * as React from "react";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { useI18n } from "@/lib/i18n";
import { fetchHome, type HomePage } from "@/lib/catalog";
import { HeroSlider } from "./HeroSlider";
import { MarqueeRail } from "./MarqueeRail";
import { ProductCard } from "@/components/product/ProductCard";
import { CategoriesSection, CountriesSection, CollectionsSection } from "./Sections";
import { CatalogError } from "@/components/shell/CatalogError";

/**
 * API reachable, catalog genuinely empty. Distinct from CatalogError on
 * purpose — this is a content problem, and pretending otherwise sends whoever
 * sees it hunting through the wrong layer.
 */
function CatalogEmpty() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center sm:px-6">
      <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-[var(--radius-xl)] bg-[var(--surface-muted)] text-2xl">
        📦
      </div>
      <h2 className="font-display text-xl font-bold">The catalog is being stocked</h2>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        The API is reachable but returned no content yet. Products, categories
        and countries appear here as soon as they are published.
      </p>
    </div>
  );
}

export function HomeView({
  initial,
  error,
}: {
  initial: HomePage;
  error?: string | null;
}) {
  const { t, locale } = useI18n();
  // Localized copy is held NEXT TO the English baseline and selected by
  // derivation, never synced into it — no setState-in-effect cascade, and a
  // failed/empty localized fetch keeps the English render instead of blanking.
  const [localized, setLocalized] = React.useState<{
    locale: string;
    data: HomePage;
  } | null>(null);

  React.useEffect(() => {
    if (locale === "en") return;
    let alive = true;
    fetchHome(locale).then(({ data: d }) => {
      if (alive && d.rails.length + d.categories.length > 0) {
        setLocalized({ locale, data: d });
      }
    });
    return () => {
      alive = false;
    };
  }, [locale]);

  const data =
    locale !== "en" && localized?.locale === locale ? localized.data : initial;

  const [marqueeRail, ...gridRails] = data.rails;

  // API unreachable is NOT the same as an empty catalog — say which one it is.
  if (error) return <CatalogError detail={error} />;

  const isEmpty =
    data.rails.length === 0 &&
    data.categories.length === 0 &&
    data.countries.length === 0 &&
    data.collections.length === 0 &&
    data.banners.length === 0;
  if (isEmpty) return <CatalogEmpty />;

  return (
    <div className="mx-auto max-w-7xl space-y-12 px-3 py-5 sm:space-y-14 sm:px-6 sm:py-6">
      <HeroSlider banners={data.banners} />

      {marqueeRail && marqueeRail.items.length > 0 && (
        <section aria-label={marqueeRail.title}>
          <div className="mb-4 flex items-end justify-between gap-3 sm:mb-5 sm:gap-4">
            <h2 className="font-display text-lg font-bold tracking-tight sm:text-2xl">
              {marqueeRail.title}
            </h2>
            <Link
              href={`/all-products?badge=${encodeURIComponent(marqueeRail.badge)}`}
              className="shrink-0 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-primary-600 transition-colors hover:border-primary-300 hover:bg-primary-50 dark:text-primary-300 dark:hover:bg-primary-950/40 sm:px-4 sm:text-sm"
            >
              {t("home.viewMore")}{" "}
              <span aria-hidden className="rtl:inline-block rtl:rotate-180">
                →
              </span>
            </Link>
          </div>
          <MarqueeRail items={marqueeRail.items} />
        </section>
      )}

      {gridRails.map(
        (rail) =>
          rail.items.length > 0 && (
            <section key={rail.key} aria-label={rail.title}>
              {/* Title only. The "8 / 30" counter was removed deliberately:
                  advertising how much is being withheld invites the visitor to
                  audit the page instead of shopping it, and on a scarcity
                  section it actively undercuts the message. */}
              <h2 className="mb-4 font-display text-lg font-bold tracking-tight sm:mb-5 sm:text-2xl">
                {rail.title}
              </h2>

              {/* Two rows of five. A priced grid, deliberately NOT another
                  slider — different section, different rhythm. */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
                {rail.items.slice(0, 10).map((p) => (
                  <ProductCard key={p.id} product={p} variant="limited" />
                ))}
              </div>

              {/* View-more sits AFTER the goods: the visitor asks for more only
                  once they've seen what's on offer, so the control belongs at
                  the end of the scan, not competing with the heading. */}
              <div className="mt-6 flex justify-center">
                <Link
                  href={`/all-products?badge=${encodeURIComponent(rail.badge)}`}
                  className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-6 py-2.5 text-sm font-bold text-primary-600 shadow-[var(--shadow-xs)] transition-all hover:-translate-y-0.5 hover:border-primary-300 hover:bg-primary-50 hover:shadow-[var(--shadow-md)] dark:text-primary-300 dark:hover:bg-primary-950/40"
                >
                  {t("home.viewMore")}
                  <span aria-hidden className="rtl:inline-block rtl:rotate-180">
                    →
                  </span>
                </Link>
              </div>
            </section>
          ),
      )}

      <CategoriesSection items={data.categories} />
      <CountriesSection items={data.countries} />
      <CollectionsSection items={data.collections} />
    </div>
  );
}

