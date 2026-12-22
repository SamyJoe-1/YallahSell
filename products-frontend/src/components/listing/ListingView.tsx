"use client";

/**
 * All Products — the classic catalog UX.
 *
 * Layout: filter sidebar (start) + results (end). Above the grid a toolbar
 * carries the result count, the in-results search box, the view-mode toggle
 * and the sort select. Below: pagination.
 *
 * State model: THE URL IS THE STATE. Every filter/sort/search/page mutation
 * writes search params (replace, no scroll jump) and the component fetches
 * from that — so every filtered view is shareable, crawlable, and the back
 * button walks the user's refinement history. Two things deliberately do NOT
 * live in the URL:
 *   - the cursor trail, because cursors are opaque server tokens and "page N"
 *     needs the trail that led there for the Previous button;
 *   - the view mode, because it is a persistent personal preference, not a
 *     property of the result set. Sharing a link should not force your grid
 *     preference on the person who opens it.
 */
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import {
  fetchProducts,
  formatCount,
  type CatalogFacets,
  type FulfillmentType,
  type ProductConnection,
  type ProductSort,
} from "@/lib/catalog";
import { ProductCard } from "@/components/product/ProductCard";
import { resolveBadge } from "@/lib/badges";
import { cn } from "@/lib/cn";
import { facetPath, type FacetType } from "@/lib/facets";

/** URL value ⇒ backend `FulfillmentType` enum value. */
const AVAIL_TO_FULFILLMENT: Record<string, FulfillmentType> = {
  in_house: "IN_HOUSE",
  services: "SERVICES",
};

const PAGE_SIZE = 40;
const VIEW_KEY = "cs-products-view";
/** Typing must not fire a query per keystroke — see SearchBox. */
const SEARCH_DEBOUNCE_MS = 300;

type ViewMode = "grid" | "list";

// ── View-mode store ──────────────────────────────────────────────────────────
//
// Backed by useSyncExternalStore, the same primitive i18n.tsx uses for the
// locale, and for the same reason: localStorage is external state. Reading it
// in an effect and calling setState would mean render → effect → setState →
// re-render on every mount — a cascading render the lint rule
// `react-hooks/set-state-in-effect` correctly rejects.
//
// The server snapshot is always "grid" so SSR output is deterministic; React
// swaps to the stored value in the post-hydration pass without a mismatch.
let currentView: ViewMode = "grid";
if (typeof window !== "undefined") {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "grid" || saved === "list") currentView = saved;
  } catch {
    /* storage unavailable — grid is a fine default */
  }
}
const viewListeners = new Set<() => void>();
const subscribeView = (cb: () => void) => {
  viewListeners.add(cb);
  return () => viewListeners.delete(cb);
};
const getViewSnapshot = () => currentView;
const getViewServerSnapshot = (): ViewMode => "grid";

function persistView(v: ViewMode) {
  currentView = v;
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* best-effort */
  }
  viewListeners.forEach((cb) => cb());
}

const SORTS: { value: ProductSort; key: string }[] = [
  { value: "DEFAULT", key: "listing.sort.default" },
  { value: "NEWEST", key: "listing.sort.newest" },
  { value: "PRICE_ASC", key: "listing.sort.priceAsc" },
  { value: "PRICE_DESC", key: "listing.sort.priceDesc" },
];

export function ListingView({
  facets,
  initial,
  lock,
}: {
  facets: CatalogFacets;
  initial: ProductConnection;
  /**
   * Set on a facet landing page (/category/…, /country/…, /collection/…).
   *
   * Those routes carry their facet in the PATH, not the query string, so the
   * URL-is-the-state model needs one addition: the locked facet is merged into
   * `selected` (otherwise the client refetch would immediately replace the
   * server's filtered results with an unfiltered page), and refinements are
   * written relative to the landing path rather than /all-products (so
   * /category/perfumes?country=SA stays on its canonical parent instead of
   * bouncing the visitor out to the generic listing).
   *
   * Undefined on /all-products — that page behaves exactly as before.
   */
  lock?: { type: FacetType; filterValue: string; slug: string };
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const params = useSearchParams();

  const [data, setData] = React.useState(initial);
  const [loading, setLoading] = React.useState(false);
  const view = React.useSyncExternalStore(
    subscribeView,
    getViewSnapshot,
    getViewServerSnapshot,
  );
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const seq = React.useRef(0);

  const selected = React.useMemo(() => {
    // Union rather than override: a locked facet is an additional constraint,
    // and de-duped so it cannot be sent twice if it also appears in the query.
    const withLock = (key: FacetType, values: string[]) =>
      lock?.type === key
        ? [...new Set([lock.filterValue, ...values])]
        : values;

    const rawPage = Number(params.get("page"));
    return {
      categories: withLock("category", params.getAll("category")),
      countries: withLock("country", params.getAll("country")),
      collections: withLock("collection", params.getAll("collection")),
      badges: params.getAll("badge"),
      availability: params.getAll("avail"),
      q: params.get("q") ?? "",
      sort: (params.get("sort") as ProductSort) ?? "DEFAULT",
      minPrice: params.get("min") ? Number(params.get("min")) : undefined,
      maxPrice: params.get("max") ? Number(params.get("max")) : undefined,
      // THE URL IS THE STATE (see file doc) — page is no exception. A bad or
      // absent value is page 1, never NaN or 0.
      page: Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1,
    };
  }, [params, lock?.type, lock?.filterValue]);

  /** Refinements stay under the landing path when one is locked. */
  const basePath = lock ? facetPath(lock.type, lock.slug) : "/all-products";

  const load = React.useCallback(
    (pageNum: number) => {
      const mySeq = ++seq.current;
      setLoading(true);
      fetchProducts({
        locale,
        categories: selected.categories.length ? selected.categories : undefined,
        countries: selected.countries.length ? selected.countries : undefined,
        collections: selected.collections.length ? selected.collections : undefined,
        badges: selected.badges.length ? selected.badges : undefined,
        fulfillmentTypes: selected.availability.length
          ? selected.availability.map((v) => AVAIL_TO_FULFILLMENT[v])
          : undefined,
        q: selected.q || undefined,
        sort: selected.sort,
        minPrice: selected.minPrice,
        maxPrice: selected.maxPrice,
        page: pageNum,
        limit: PAGE_SIZE,
      })
        .then((res) => {
          // Out-of-order guard: a slow early request must never overwrite the
          // results of a later, more specific one.
          if (mySeq !== seq.current) return;
          setData(res);
          window.scrollTo({ top: 0, behavior: "smooth" });
        })
        .catch(() => {
          /* keep last good page */
        })
        .finally(() => {
          if (mySeq === seq.current) setLoading(false);
        });
    },
    [locale, selected],
  );

  const writeParams = React.useCallback(
    (mutate: (p: URLSearchParams) => void, push = false) => {
      const next = new URLSearchParams(params.toString());
      mutate(next);
      const qs = next.toString();
      const url = qs ? `${basePath}?${qs}` : basePath;
      // Page steps push a history entry so browser Back returns to the
      // previous page; filters/search keep replacing to avoid history spam.
      if (push) router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [params, router, basePath],
  );

  // Refetch whenever URL filters, sort, search or locale change — and reset
  // to page 1 when they do, exactly like changing a filter always has. Page
  // itself is excluded from this key: it gets its own effect below, because
  // a page change must NOT reset itself back to 1.
  const filterKey =
    JSON.stringify({ ...selected, page: undefined }) + locale;
  const isFirst = React.useRef(true);
  const prevFilterKey = React.useRef(filterKey);
  React.useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      prevFilterKey.current = filterKey;
      return; // initial data came from the server render
    }
    if (filterKey !== prevFilterKey.current) {
      prevFilterKey.current = filterKey;
      if (selected.page !== 1) {
        // Triggers the page-effect below with page=1 once the URL updates.
        writeParams((next) => next.delete("page"));
      } else {
        load(1);
      }
      return;
    }
    // Same filters, different page: a numbered click, Prev/Next, a browser
    // back/forward step, or a refresh landing on `?page=N`.
    load(selected.page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, selected.page]);

  const setParam = (key: string, value: string | null) => {
    writeParams((next) => {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    });
  };

  const toggleParam = (key: string, value: string) => {
    writeParams((next) => {
      const all = next.getAll(key);
      next.delete(key);
      const set = new Set(all);
      if (set.has(value)) set.delete(value);
      else set.add(value);
      for (const v of set) next.append(key, v);
    });
  };

  const goToPage = (n: number) => {
    if (n === selected.page) return;
    writeParams((next) => {
      if (n <= 1) next.delete("page");
      else next.set("page", String(n));
    }, true);
  };
  const totalPages = Math.max(1, Math.ceil(data.totalCount / PAGE_SIZE));
  const goNext = () => {
    if (selected.page >= totalPages) return;
    goToPage(selected.page + 1);
  };
  const goPrev = () => {
    if (selected.page <= 1) return;
    goToPage(selected.page - 1);
  };

  const activeCount =
    selected.categories.length +
    selected.countries.length +
    selected.collections.length +
    selected.badges.length +
    selected.availability.length +
    (selected.q ? 1 : 0) +
    (selected.minPrice != null ? 1 : 0) +
    (selected.maxPrice != null ? 1 : 0);

  const filterPanel = (
    <FilterPanel
      facets={facets}
      selected={selected}
      activeCount={activeCount}
      locale={locale}
      onToggle={toggleParam}
      onSet={setParam}
      onWrite={writeParams}
      onClear={() => router.replace("/all-products", { scroll: false })}
    />
  );

  return (
    <div className="mx-auto max-w-7xl px-3 py-5 sm:px-6 sm:py-6">
      <div className="flex gap-8">
        {/* ── Sidebar (desktop) ────────────────────────────────────────────── */}
        <aside className="hidden w-64 shrink-0 lg:block" aria-label={t("listing.filters")}>
          <div className="cs-scroll-thin sticky top-20 max-h-[calc(100vh-6rem)] space-y-6 overflow-y-auto pe-2">
            {filterPanel}
          </div>
        </aside>

        {/* ── Results ──────────────────────────────────────────────────────── */}
        <div className="min-w-0 flex-1">
          <h1 className="mb-4 font-display text-xl font-bold tracking-tight sm:text-2xl">
            {t("listing.title")}
          </h1>

          {/* Toolbar */}
          <div className="mb-5 space-y-3">
            <SearchBox
              value={selected.q}
              onCommit={(q) => setParam("q", q || null)}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[var(--text-muted)]" aria-live="polite">
                {t("listing.showing", {
                  shown: data.items.length,
                  total: formatCount(data.totalCount, data.totalCountRounded, locale),
                })}{" "}
                {t("listing.page", { page: selected.page })}
              </p>

              <div className="flex min-w-0 items-center gap-2">
                {/* Filters — mobile only; the sidebar covers desktop */}
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold transition-colors hover:border-primary-300 lg:hidden"
                >
                  <FilterIcon className="h-4 w-4" />
                  {t("listing.filters")}
                  {activeCount > 0 && (
                    <span className="rounded-full bg-primary-600 px-1.5 text-[10px] font-bold text-white">
                      {activeCount}
                    </span>
                  )}
                </button>

                <ViewToggle view={view} onChange={persistView} />

                <label className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="hidden text-[var(--text-faint)] sm:inline">
                    {t("listing.sortBy")}
                  </span>
                  <select
                    value={selected.sort}
                    onChange={(e) =>
                      setParam("sort", e.target.value === "DEFAULT" ? null : e.target.value)
                    }
                    className="min-w-0 truncate rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm outline-none focus:border-primary-400"
                  >
                    {SORTS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {t(s.key as Parameters<typeof t>[0])}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>

          {/* Results */}
          {data.items.length > 0 ? (
            <div
              className={cn(
                view === "grid"
                  ? "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4"
                  : "flex flex-col gap-3",
                loading && "pointer-events-none opacity-50 transition-opacity",
              )}
            >
              {data.items.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  variant={view === "list" ? "list" : "default"}
                />
              ))}
            </div>
          ) : (
            <div className="grid place-items-center rounded-[var(--radius-lg)] border border-dashed border-[var(--border)] py-24 text-center">
              <p className="max-w-xs text-sm text-[var(--text-muted)]">
                {t("listing.empty")}
              </p>
            </div>
          )}

          {/* Pagination — mobile keeps the plain Prev/current/Next strip
                unchanged (`flex min-[451px]:hidden`); above 450px gets numbered pages. */}
            <nav className="mt-8 flex items-center justify-center gap-3 min-[451px]:hidden" aria-label="Pagination">
            <button
              type="button"
              onClick={goPrev}
              disabled={selected.page <= 1 || loading}
              className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-semibold transition-colors enabled:hover:border-primary-300 enabled:hover:text-primary-600 disabled:opacity-40"
            >
              <span className="rtl:inline-block rtl:rotate-180">←</span> {t("listing.prev")}
            </button>
            <span className="min-w-10 text-center text-sm font-bold">{selected.page}</span>
            <button
              type="button"
              onClick={goNext}
              disabled={!data.pageInfo.hasNextPage || loading}
              className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-semibold transition-colors enabled:hover:border-primary-300 enabled:hover:text-primary-600 disabled:opacity-40"
            >
              {t("listing.next")} <span className="rtl:inline-block rtl:rotate-180">→</span>
            </button>
          </nav>

          <NumberedPagination
            className="mt-8 hidden min-[451px]:flex"
            page={selected.page}
            totalPages={totalPages}
            loading={loading}
            onGo={goToPage}
            onPrev={goPrev}
            onNext={goNext}
            hasNextPage={data.pageInfo.hasNextPage}
            prevLabel={t("listing.prev")}
            nextLabel={t("listing.next")}
          />
        </div>
      </div>

      {/* ── Mobile filter drawer ───────────────────────────────────────────── */}
      {filtersOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close filters"
            onClick={() => setFiltersOpen(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <div className="absolute inset-y-0 start-0 flex w-[86%] max-w-sm flex-col bg-[var(--surface)] shadow-[var(--shadow-lg)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <h2 className="font-display text-base font-bold">{t("listing.filters")}</h2>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label={t("nav.close")}
                className="grid h-8 w-8 place-items-center rounded-full border border-[var(--border)]"
              >
                ✕
              </button>
            </div>
            <div className="cs-scroll-thin flex-1 space-y-6 overflow-y-auto px-4 py-4">{filterPanel}</div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * In-results search.
 *
 * Debounced: the URL (and therefore the query) is only written once typing
 * settles. Writing on every keystroke would push a history entry and fire a
 * request per character — at catalog scale that is a self-inflicted load test.
 *
 * The input keeps its own state so it stays responsive, and re-syncs when the
 * URL changes from somewhere else (a shared link, the Clear-all button).
 */
function SearchBox({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (q: string) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = React.useState(value);
  const committed = React.useRef(value);

  React.useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setDraft(value);
    }
  }, [value]);

  React.useEffect(() => {
    if (draft === committed.current) return;
    const id = window.setTimeout(() => {
      committed.current = draft;
      onCommit(draft.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        committed.current = draft;
        onCommit(draft.trim());
      }}
      className="relative"
    >
      <SearchGlyph className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-faint)]" />
      <input
        type="search"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t("listing.searchPlaceholder")}
        aria-label={t("listing.searchLabel")}
        className="h-10 w-full rounded-full border border-[var(--border)] bg-[var(--surface)] ps-10 pe-10 text-sm outline-none transition-colors focus:border-primary-400 focus:shadow-[var(--shadow-sm)]"
      />
      {draft && (
        <button
          type="button"
          onClick={() => {
            setDraft("");
            committed.current = "";
            onCommit("");
          }}
          aria-label={t("listing.searchClear")}
          className="absolute end-3 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-full bg-[var(--surface-muted)] text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          ✕
        </button>
      )}
    </form>
  );
}

/** Grid ⇄ list. A segmented control, so the current mode is always visible. */
function ViewToggle({
  view,
  onChange,
}: {
  view: ViewMode;
  onChange: (v: ViewMode) => void;
}) {
  const { t } = useI18n();
  const base =
    "grid h-8 w-8 place-items-center rounded-[var(--radius-sm)] transition-colors";
  return (
    <div
      role="group"
      aria-label={t("listing.view.grid") + " / " + t("listing.view.list")}
      className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-0.5"
    >
      <button
        type="button"
        onClick={() => onChange("grid")}
        aria-pressed={view === "grid"}
        aria-label={t("listing.view.grid")}
        title={t("listing.view.grid")}
        className={cn(
          base,
          view === "grid"
            ? "bg-primary-600 text-white"
            : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]",
        )}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
        </svg>
      </button>
      <button
        type="button"
        onClick={() => onChange("list")}
        aria-pressed={view === "list"}
        aria-label={t("listing.view.list")}
        title={t("listing.view.list")}
        className={cn(
          base,
          view === "list"
            ? "bg-primary-600 text-white"
            : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]",
        )}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
          <rect x="3" y="4" width="18" height="5" rx="1.5" />
          <rect x="3" y="11.5" width="18" height="5" rx="1.5" />
          <rect x="3" y="19" width="18" height="2" rx="1" opacity=".45" />
        </svg>
      </button>
    </div>
  );
}

// ── Filter panel (shared by the desktop sidebar and the mobile drawer) ───────

interface Selected {
  categories: string[];
  countries: string[];
  collections: string[];
  badges: string[];
  /** `"in_house"` / `"services"` — URL param `avail`, repeated like `category`. */
  availability: string[];
  q: string;
  sort: ProductSort;
  minPrice?: number;
  maxPrice?: number;
}

/** Static — always exactly 2 options, so this is not sourced from `facets`. */
const AVAILABILITY_OPTIONS: { value: string; labelKey: "listing.inHouse" | "listing.services" }[] = [
  { value: "in_house", labelKey: "listing.inHouse" },
  { value: "services", labelKey: "listing.services" },
];

function FilterPanel({
  facets,
  selected,
  activeCount,
  locale,
  onToggle,
  onSet,
  onWrite,
  onClear,
}: {
  facets: CatalogFacets;
  selected: Selected;
  activeCount: number;
  locale: Parameters<typeof formatCount>[2];
  onToggle: (key: string, value: string) => void;
  onSet: (key: string, value: string | null) => void;
  onWrite: (mutate: (p: URLSearchParams) => void) => void;
  onClear: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-bold">{t("listing.filters")}</h2>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="text-xs font-semibold text-danger hover:underline"
          >
            {t("listing.clear")} ({activeCount})
          </button>
        )}
      </div>

      {/* Badges (radio-style: one highlight at a time).
          The API sends a configured title when the badge has a homepage rail
          and the raw value otherwise, so everything goes through the same
          badge registry the product cards use — a facet can never render as
          `top_selling`. */}
      {/* Each badge wears its own colour here, not a neutral checkbox row: the
          badge IS a colour in the shopper's head after seeing the rails and the
          cards, so the filter that selects it has to speak the same language.
          The radio stays in the DOM (sr-only) — keyboard arrows, the radiogroup
          role and the name-based exclusivity all come from the platform; only
          the paint is ours. */}
      <FilterGroup title={t("listing.badges")} count={facets.badges.length}>
        <div className="flex flex-col gap-1.5 p-0.5">
          {facets.badges.map((b) => {
            const spec = resolveBadge(b.badge, locale);
            // Registry wins for badges it knows (localized + icon-matched);
            // otherwise the admin's configured title, falling back to humanized.
            const label = spec.known ? spec.label : b.title || spec.label;
            const Icon = spec.Icon;
            const on = selected.badges.includes(b.badge);
            return (
              <label
                key={b.badge}
                className={cn(
                  "group flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5",
                  "text-sm font-semibold transition-all duration-200",
                  "focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--ring)]",
                  on ? spec.chipOn : spec.chip,
                )}
              >
                <input
                  type="radio"
                  name="badge"
                  checked={on}
                  onChange={() => onSet("badge", on ? null : b.badge)}
                  onClick={() => {
                    if (on) onSet("badge", null);
                  }}
                  className="sr-only"
                />
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
                    on && "drop-shadow-[0_1px_2px_rgba(0,0,0,.25)]",
                  )}
                />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {on && (
                  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" aria-hidden>
                    <path
                      fill="currentColor"
                      d="M8.1 14.6 4 10.5l1.4-1.4 2.7 2.7 6.5-6.5L16 6.7l-7.9 7.9Z"
                    />
                  </svg>
                )}
              </label>
            );
          })}
        </div>
      </FilterGroup>

      <FilterGroup title={t("listing.categories")} count={facets.categories.length}>
        {facets.categories.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 transition-colors hover:bg-[var(--surface-muted)]">
            <input
              type="checkbox"
              checked={selected.categories.includes(c.slug)}
              onChange={() => onToggle("category", c.slug)}
            />
            <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
          </label>
        ))}
      </FilterGroup>

      {/* Countries — dense UI is exactly where a flag belongs */}
      <FilterGroup title={t("listing.countries")} count={facets.countries.length}>
        {facets.countries.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 transition-colors hover:bg-[var(--surface-muted)]">
            <input
              type="checkbox"
              checked={selected.countries.includes(c.code)}
              onChange={() => onToggle("country", c.code)}
            />
            {/* The real national flag, not the homepage artwork. The painted
                /public/flags files are a homepage-only treatment; at 16px they
                read as a smudge. `code` is ISO-3166 alpha-2, which is exactly
                what flagcdn keys on, so no mapping table is needed. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://flagcdn.com/${c.code.toLowerCase()}.svg`}
              alt=""
              draggable={false}
              className="h-4 w-6 shrink-0 rounded-[2px] object-cover ring-1 ring-black/10"
            />
            <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
          </label>
        ))}
      </FilterGroup>

      <FilterGroup title={t("listing.collections")} count={facets.collections.length}>
        {facets.collections.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onToggle("collection", c.slug)}
            className={cn(
              "block py-1 text-start text-sm transition-colors hover:text-primary-600",
              selected.collections.includes(c.slug)
                ? "font-bold text-primary-600 dark:text-primary-300"
                : "text-[var(--text-muted)]",
            )}
          >
            {c.name}
          </button>
        ))}
      </FilterGroup>

      <FilterGroup title={t("listing.availability")} count={AVAILABILITY_OPTIONS.length}>
        {AVAILABILITY_OPTIONS.map((opt) => (
          <label key={opt.value} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 transition-colors hover:bg-[var(--surface-muted)]">
            <input
              type="checkbox"
              checked={selected.availability.includes(opt.value)}
              onChange={() => onToggle("avail", opt.value)}
            />
            <span className="min-w-0 flex-1 truncate text-sm">{t(opt.labelKey)}</span>
          </label>
        ))}
      </FilterGroup>

      <FilterGroup title={t("listing.price")} count={facets.maxPrice > 0 ? 1 : 0}>
        <PriceInputs
          // Remount when the URL bounds change from the outside (a shared link,
          // Clear-all) so the slider and the boxes re-seed from the new truth.
          key={`${selected.minPrice ?? ""}-${selected.maxPrice ?? ""}`}
          floor={facets.minPrice}
          ceiling={facets.maxPrice}
          locale={locale}
          min={selected.minPrice}
          max={selected.maxPrice}
          onApply={(min, max) =>
            onWrite((next) => {
              if (min != null) next.set("min", String(min));
              else next.delete("min");
              if (max != null) next.set("max", String(max));
              else next.delete("max");
            })
          }
        />
      </FilterGroup>
    </>
  );
}

/**
 * A filter group renders NOTHING when it has no options.
 *
 * An empty facet that still drew its heading showed up as "COUNTRIES" followed
 * by a bare line — a label promising controls that do not exist. An absent
 * filter is honest; an empty labelled box is a bug report waiting to happen.
 */
function FilterGroup({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <fieldset className="border-t border-[var(--border)] pt-4">
      <legend className="mb-2 pe-2 text-xs font-bold uppercase tracking-widest text-[var(--text-faint)]">
        {title}
      </legend>
      <div className="cs-scroll-thin overflow-y-auto">{children}</div>
    </fieldset>
  );
}

/**
 * Price filter: dual-thumb slider over the two number boxes.
 *
 * The slider is built on two NATIVE range inputs rather than a slider library —
 * see the `.cs-range` block in globals.css for why (platform keyboard + a11y,
 * zero dependency, and nothing to keep patched).
 *
 * Commit policy: dragging updates only local state, so the bubbles track the
 * thumb at 60fps without touching the URL. The filter is committed on release
 * (pointerup / keyup) — one navigation and one query per gesture, not per
 * pixel. Same reasoning as the debounced SearchBox above.
 *
 * Params are dropped when a handle sits on its bound: "the whole catalogue" is
 * the absence of a filter, not `min=0&max=9999`, and that keeps the canonical
 * URL of an unfiltered view clean for crawlers.
 */
function PriceInputs({
  floor,
  ceiling,
  locale,
  min,
  max,
  onApply,
}: {
  floor: number;
  ceiling: number;
  locale: Parameters<typeof formatCount>[2];
  min?: number;
  max?: number;
  onApply: (min?: number, max?: number) => void;
}) {
  const { t } = useI18n();
  const [lo, setLo] = React.useState(min?.toString() ?? "");
  const [hi, setHi] = React.useState(max?.toString() ?? "");

  // A degenerate facet (every product the same price) would divide by zero.
  const usable = ceiling > floor;
  const clamp = (n: number) => Math.min(ceiling, Math.max(floor, n));
  const loNum = clamp(lo === "" ? floor : Number(lo));
  const hiNum = clamp(hi === "" ? ceiling : Number(hi));

  const commit = (a: number, b: number) =>
    onApply(a <= floor ? undefined : a, b >= ceiling ? undefined : b);

  return (
    <form
      className="space-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        commit(loNum, hiNum);
      }}
    >
      {usable && (
        <RangeSlider
          floor={floor}
          ceiling={ceiling}
          locale={locale}
          lo={loNum}
          hi={hiNum}
          onDrag={(a, b) => {
            setLo(String(a));
            setHi(String(b));
          }}
          onCommit={commit}
        />
      )}

      <div className="flex items-center gap-2">
        <input
          inputMode="numeric"
          value={lo}
          onChange={(e) => setLo(e.target.value.replace(/\D/g, ""))}
          placeholder={t("listing.minPrice")}
          className="h-8 w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-primary-400"
        />
        <span className="text-[var(--text-faint)]">–</span>
        <input
          inputMode="numeric"
          value={hi}
          onChange={(e) => setHi(e.target.value.replace(/\D/g, ""))}
          placeholder={t("listing.maxPrice")}
          className="h-8 w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-primary-400"
        />
        <button
          type="submit"
          className="h-8 shrink-0 rounded-[var(--radius-sm)] bg-primary-600 px-3 text-xs font-bold text-white transition-colors hover:bg-primary-700"
        >
          {t("listing.apply")}
        </button>
      </div>
    </form>
  );
}

/**
 * The slider itself.
 *
 * Two invariants it must never break:
 *  1. `lo <= hi`. Each thumb clamps against the other on every input event, so
 *     dragging one past the other pushes rather than inverts the range — an
 *     inverted range would send min>max to the API and return nothing.
 *  2. Both thumbs stay grabbable when they overlap. `data-near` (written
 *     straight to the DOM, never through state — this fires on every pointer
 *     move and a re-render per move is exactly the junior mistake to avoid)
 *     hands pointer events to whichever thumb the cursor is closer to.
 */
function RangeSlider({
  floor,
  ceiling,
  locale,
  lo,
  hi,
  onDrag,
  onCommit,
}: {
  floor: number;
  ceiling: number;
  locale: Parameters<typeof formatCount>[2];
  lo: number;
  hi: number;
  onDrag: (lo: number, hi: number) => void;
  onCommit: (lo: number, hi: number) => void;
}) {
  const { t } = useI18n();
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const dragging = React.useRef(false);

  const span = ceiling - floor;
  const pct = (n: number) => ((n - floor) / span) * 100;
  // Step 1, deliberately. A coarser step has to divide the span exactly or the
  // browser snaps the top thumb to the last aligned stop and the true ceiling
  // becomes unreachable — the most expensive product silently drops out of its
  // own "whole range" view. Prices are integers, and Chrome/Firefox already map
  // PageUp/PageDown to a tenth of the range regardless of step, so a wide
  // catalogue is still crossable from the keyboard.
  const step = 1;

  const nf = new Intl.NumberFormat(
    locale === "ar" ? "ar-SA" : locale === "ru" ? "ru-RU" : "en-US",
    { maximumFractionDigits: 0 },
  );

  /** Point the pointer events at the nearer thumb — see the doc block. */
  const aim = (clientX: number) => {
    const el = wrapRef.current;
    if (!el || dragging.current) return;
    const r = el.getBoundingClientRect();
    const p = ((clientX - r.left) / r.width) * 100;
    el.dataset.near =
      Math.abs(p - pct(lo)) <= Math.abs(p - pct(hi)) ? "lo" : "hi";
  };

  const release = () => {
    dragging.current = false;
    onCommit(lo, hi);
  };

  return (
    <div
      ref={wrapRef}
      className="cs-range"
      data-near="lo"
      style={
        { "--lo": pct(lo), "--hi": pct(hi) } as React.CSSProperties
      }
      onPointerMove={(e) => aim(e.clientX)}
      onPointerDown={(e) => {
        aim(e.clientX);
        dragging.current = true;
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <output className="cs-range-bubble" style={{ "--p": pct(lo) } as React.CSSProperties}>
        {nf.format(lo)}
      </output>
      <output className="cs-range-bubble" style={{ "--p": pct(hi) } as React.CSSProperties}>
        {nf.format(hi)}
      </output>

      <div className="cs-range-track" aria-hidden>
        <div className="cs-range-fill" />
      </div>

      <input
        type="range"
        className="cs-range-input cs-range-input-lo"
        min={floor}
        max={ceiling}
        step={step}
        value={lo}
        aria-label={t("listing.minPrice")}
        aria-valuetext={nf.format(lo)}
        onChange={(e) => onDrag(Math.min(Number(e.target.value), hi), hi)}
        onKeyUp={() => onCommit(lo, hi)}
      />
      <input
        type="range"
        className="cs-range-input cs-range-input-hi"
        min={floor}
        max={ceiling}
        step={step}
        value={hi}
        aria-label={t("listing.maxPrice")}
        aria-valuetext={nf.format(hi)}
        onChange={(e) => onDrag(lo, Math.max(Number(e.target.value), lo))}
        onKeyUp={() => onCommit(lo, hi)}
      />
    </div>
  );
}

// ── Numbered pagination (desktop/tablet only — see call site) ────────────────

/**
 * Builds the window of page numbers to render: the current page ±`delta`,
 * plus page 1 and the last page always, with `"…"` filling any gap. Owner
 * spec: a few steps back and forward around the current page, capped so the
 * strip never grows with the catalog (an ellipsis absorbs the rest).
 */
function paginationWindow(
  page: number,
  totalPages: number,
  delta = 2,
): (number | "…")[] {
  const pages = new Set<number>();
  pages.add(1);
  pages.add(totalPages);
  for (let p = page - delta; p <= page + delta; p++) {
    if (p >= 1 && p <= totalPages) pages.add(p);
  }
  const sorted = [...pages].sort((a, b) => a - b);

  const out: (number | "…")[] = [];
  let prev: number | undefined;
  for (const p of sorted) {
    if (prev !== undefined && p - prev > 1) out.push("…");
    out.push(p);
    prev = p;
  }
  return out;
}

function NumberedPagination({
  className,
  page,
  totalPages,
  loading,
  onGo,
  onPrev,
  onNext,
  hasNextPage,
  prevLabel,
  nextLabel,
}: {
  className?: string;
  page: number;
  totalPages: number;
  loading: boolean;
  onGo: (n: number) => void;
  onPrev: () => void;
  onNext: () => void;
  hasNextPage: boolean;
  prevLabel: string;
  nextLabel: string;
}) {
  if (totalPages <= 1) return null;
  const items = paginationWindow(page, totalPages);

  return (
    <nav className={cn("items-center justify-center gap-1 sm:gap-1.5", className)} aria-label="Pagination">      <button
        type="button"
        onClick={onPrev}
        disabled={page <= 1 || loading}
        aria-label={prevLabel}
        className="grid h-8 w-8 place-items-center sm:h-9 sm:w-9 rounded-full border border-[var(--border)] text-sm font-semibold transition-colors enabled:hover:border-primary-300 enabled:hover:text-primary-600 disabled:opacity-40"
      >
        <span className="rtl:inline-block rtl:rotate-180">←</span>
      </button>

      {items.map((it, i) =>
        it === "…" ? (
          <span
            key={`e${i}`}
            className="grid h-8 w-8 place-items-center sm:h-9 sm:w-9 text-sm text-[var(--text-faint)]"
            aria-hidden
          >
            …
          </span>
        ) : (
          <button
            key={it}
            type="button"
            onClick={() => onGo(it)}
            disabled={loading}
            aria-current={it === page ? "page" : undefined}
            className={cn(
              "grid h-8 w-8 place-items-center sm:h-9 sm:w-9 rounded-full text-sm font-semibold transition-colors disabled:opacity-40",
              it === page
                ? "bg-primary-600 text-white"
                : "border border-[var(--border)] hover:border-primary-300 hover:text-primary-600",
            )}
          >
            {it}
          </button>
        ),
      )}

      <button
        type="button"
        onClick={onNext}
        disabled={!hasNextPage || page >= totalPages || loading}
        aria-label={nextLabel}
        className="grid h-8 w-8 place-items-center sm:h-9 sm:w-9 rounded-full border border-[var(--border)] text-sm font-semibold transition-colors enabled:hover:border-primary-300 enabled:hover:text-primary-600 disabled:opacity-40"
      >
        <span className="rtl:inline-block rtl:rotate-180">→</span>
      </button>
    </nav>
  );
}

// ── Icons ────────────────────────────────────────────────────────────────────

function SearchGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function FilterIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden>
      <path d="M3 5h18M6 12h12M10 19h4" />
    </svg>
  );
}
