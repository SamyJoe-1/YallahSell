import { cn } from "@/lib/cn";

/**
 * Route-level loading skeletons for the catalog.
 *
 * WHY THESE EXIST. The pages under /app are async Server Components that await
 * a catalog fetch, and there was no `loading.tsx` anywhere in this app. Without
 * a Suspense fallback, a navigation holds the OLD page until the fetch resolves
 * on a warm cache, or — on the very first load — paints the shared layout
 * (navbar + footer) with a blank hole where the page should be until the data
 * arrives, then snaps the whole thing in at once. Both read as "nothing is
 * happening". A `loading.tsx` per segment gives Next an instant, prefetched
 * fallback, so a route change shows the shape of the destination immediately.
 *
 * These deliberately MIRROR the real page geometry (same max-width, same grid,
 * same card aspect) so the swap to live content shifts nothing. They lean on
 * the existing `.cs-skeleton` shimmer from globals.css — the same class the
 * image placeholders already use — so the whole app shimmers with one rhythm.
 *
 * Each exported block is `role="status"` + a single polite `sr-only` label:
 * a screen reader hears "Loading products", not a reading of every grey box.
 */

/** One shimmering block. Compose these; they carry no layout opinion. */
export function Sk({ className }: { className?: string }) {
  return <span aria-hidden className={cn("cs-skeleton block rounded", className)} />;
}

/**
 * A product card placeholder — image square, title lines, a price. Matches
 * ProductCard's footprint so grids don't reflow when the real cards land.
 */
export function CardSkeleton() {
  return (
    <div
      aria-hidden
      className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]"
    >
      <Sk className="aspect-square w-full rounded-none" />
      <div className="flex flex-col gap-2 p-3">
        <Sk className="h-3 w-full" />
        <Sk className="h-3 w-2/3" />
        <Sk className="mt-1 h-4 w-1/2" />
      </div>
    </div>
  );
}

/** A responsive grid of card placeholders — the shape every listing shares. */
export function ProductGridSkeleton({
  count = 10,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5",
        className,
      )}
    >
      {Array.from({ length: count }, (_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

/**
 * The home page: a hero band, one wide rail, and two priced grids — the
 * skeleton of HomeView's actual composition.
 */
export function HomeSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="mx-auto max-w-7xl space-y-12 px-3 py-5 sm:space-y-14 sm:px-6 sm:py-6"
    >
      <span className="sr-only">Loading…</span>

      {/* Hero */}
      <Sk className="h-[220px] w-full rounded-[var(--radius-xl)] sm:h-[300px] lg:h-[360px]" />

      {/* Marquee rail */}
      <section>
        <div className="mb-4 flex items-end justify-between gap-3 sm:mb-5">
          <Sk className="h-6 w-44" />
          <Sk className="h-8 w-24 rounded-full" />
        </div>
        <div className="flex gap-3 overflow-hidden sm:gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="w-40 shrink-0 sm:w-52">
              <CardSkeleton />
            </div>
          ))}
        </div>
      </section>

      {/* Two priced grids */}
      {[0, 1].map((r) => (
        <section key={r}>
          <Sk className="mb-4 h-6 w-52 sm:mb-5" />
          <ProductGridSkeleton count={5} />
        </section>
      ))}
    </div>
  );
}

/**
 * The listing page: a filter rail beside a product grid on desktop, the grid
 * alone on mobile — mirroring ListingView's two-column fold.
 */
export function ListingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="mx-auto max-w-7xl px-3 py-5 sm:px-6 sm:py-6"
    >
      <span className="sr-only">Loading products…</span>

      {/* Heading + result count */}
      <Sk className="h-7 w-56" />
      <Sk className="mt-2 h-3 w-32" />

      <div className="mt-6 flex gap-6">
        {/* Filter rail (desktop) */}
        <aside className="hidden w-60 shrink-0 flex-col gap-6 lg:flex">
          {[0, 1, 2].map((g) => (
            <div key={g} className="flex flex-col gap-3">
              <Sk className="h-4 w-28" />
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex items-center gap-2.5">
                  <Sk className="h-4 w-4 rounded" />
                  <Sk className="h-3 flex-1" />
                </div>
              ))}
            </div>
          ))}
        </aside>

        {/* Grid */}
        <div className="min-w-0 flex-1">
          {/* Sort/toolbar row */}
          <div className="mb-4 flex items-center justify-between gap-3">
            <Sk className="h-9 w-28 rounded-full lg:hidden" />
            <div className="flex-1" />
            <Sk className="h-9 w-40 rounded-full" />
          </div>
          <ProductGridSkeleton count={12} className="lg:grid-cols-4" />
        </div>
      </div>
    </div>
  );
}

/**
 * The product detail page: reference column (gallery) beside the decision
 * column (tabs, cost, logistics) — the two-column fold ProductView draws at lg.
 */
export function ProductSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-4 sm:px-6"
    >
      <span className="sr-only">Loading…</span>

      {/* Breadcrumb + title */}
      <Sk className="h-3 w-48" />
      <Sk className="mt-3 h-8 w-3/4 max-w-[32rem]" />

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,42%)_minmax(0,58%)] lg:items-start lg:gap-8">
        {/* Left: gallery */}
        <div className="flex flex-col gap-3">
          <Sk className="aspect-square w-full rounded-[var(--radius-lg)]" />
          <div className="flex gap-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Sk key={i} className="h-16 w-16 rounded-[var(--radius-md)]" />
            ))}
          </div>
        </div>

        {/* Right: decision */}
        <div className="flex min-w-0 flex-col gap-4">
          <Sk className="h-10 w-56 rounded-full" />

          <div className="flex flex-wrap items-start gap-4">
            <div className="flex min-w-[220px] flex-1 basis-[220px] flex-col gap-4">
              <div>
                <Sk className="mb-2 h-3 w-28" />
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: 4 }, (_, i) => (
                    <Sk key={i} className="h-8 w-14 rounded-full" />
                  ))}
                </div>
              </div>
              <div>
                <Sk className="mb-2 h-3 w-20" />
                <Sk className="h-10 w-full rounded-[var(--radius-xs)]" />
              </div>
            </div>
            {/* Cost panel */}
            <Sk className="h-56 w-full max-w-[380px] grow-0 basis-[380px] rounded-[var(--radius-md)]" />
          </div>

          <Sk className="h-16 w-full rounded-[var(--radius-md)]" />
          <Sk className="h-14 w-full rounded-[var(--radius-md)]" />
        </div>
      </div>
    </div>
  );
}
