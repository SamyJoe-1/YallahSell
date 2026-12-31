"use client";

import * as React from "react";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Modal";
import { useI18n, type MessageKey } from "@/lib/i18n";
import {
  fetchIntegrationSkus,
  MARKET_LABEL,
  type IntegrationMarket,
  type IntegrationSku,
} from "@/lib/api/integrations";

/**
 * Which products this connection may create orders against.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE SEARCH IS SERVER-SIDE, AND THAT IS THE WHOLE DESIGN
 * ─────────────────────────────────────────────────────────────────────────────
 * The legal set is the intersection of (country, market, owner):
 *
 *   dropshipping → platform stock in this country
 *   wholesale    → THIS MERCHANT'S OWN stock in this country, and nobody else's
 *
 * Only the server can compute that last one safely, so this component never
 * holds "all products" and filters locally. It queries per keystroke (debounced)
 * and the server caps the result. Fetching the whole catalogue to filter it in
 * the browser would ship 10k rows to answer a five-character search — and in
 * wholesale mode it would ship other merchants' stock to a client that is only
 * trusted not to display it.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SELECTED ROWS ARE HELD LOCALLY, NOT RE-FETCHED
 * ─────────────────────────────────────────────────────────────────────────────
 * A selected SKU must keep rendering after the search box changes and it drops
 * out of the results — otherwise the chip list empties as you type and looks
 * like the selection was lost. So `selected` is its own map, seeded from the
 * loaded integration and added to on click.
 *
 * The parent CLEARS the selection when country or market changes, because those
 * define the legal set. That is handled there, not here, so this component has
 * exactly one job.
 */
export function ProductScopePicker({
  countryId,
  market,
  onMarketChange,
  marketLocked,
  userId,
  specific,
  onSpecificChange,
  value,
  onChange,
  initialRows,
}: {
  countryId: number | null;
  market: IntegrationMarket;
  onMarketChange: (m: IntegrationMarket) => void;
  marketLocked?: boolean;
  /** Admin only — whose stock to offer. Ignored for a merchant. */
  userId?: string;
  /** false = all products, true = only the picked ones (`value`). */
  specific: boolean;
  onSpecificChange: (specific: boolean) => void;
  value: string[];
  onChange: (ids: string[]) => void;
  /** Already-attached rows loaded with the integration, for chip labels. */
  initialRows?: IntegrationSku[];
}) {
  const { t } = useI18n();
  const [search, setSearch] = React.useState("");
  const [results, setResults] = React.useState<IntegrationSku[]>([]);
  const [loading, setLoading] = React.useState(false);
  /** skuId → row, so a chip survives leaving the current result page. */
  const [known, setKnown] = React.useState<Map<string, IntegrationSku>>(new Map());
  React.useEffect(() => {
    if (!initialRows?.length) return;
    setKnown((prev) => {
      const next = new Map(prev);
      for (const r of initialRows) next.set(r.skuId, r);
      return next;
    });
  }, [initialRows]);

  // Debounced: a query per keystroke against a SKU table is a scan generator,
  // and the picker is useful the moment typing pauses, not before.
  // Wholesale is the merchant's own small stock — worth suggesting straight
  // away. Dropshipping is the whole platform catalogue — showing anything
  // before a search narrows it would just be a scan dressed up as a hint.
  const suggestBeforeTyping = market === "wholesale";

  React.useEffect(() => {
    if (!countryId || (!suggestBeforeTyping && !search.trim())) {
      setResults([]);
      return;
    }
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      fetchIntegrationSkus({ countryId, market, userId, search: search.trim() || undefined })
        .then((rows) => {
          if (!alive) return;
          setResults(rows);
          setKnown((prev) => {
            const next = new Map(prev);
            for (const r of rows) next.set(r.skuId, r);
            return next;
          });
        })
        .catch(() => {
          if (alive) setResults([]);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [countryId, market, userId, search, suggestBeforeTyping]);

  const selected = new Set(value);
  const toggle = (sku: IntegrationSku): void => {
    setKnown((prev) => new Map(prev).set(sku.skuId, sku));
    onChange(
      selected.has(sku.skuId)
        ? value.filter((id) => id !== sku.skuId)
        : [...value, sku.skuId],
    );
  };

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-[var(--border)] p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
        <div className="w-full shrink-0 sm:w-65">
          <MarketToggle value={market} onChange={onMarketChange} locked={!!marketLocked} t={t} />
        </div>

        <header className="min-w-0">
          <h2 className="text-sm font-semibold">{t("col.products")}</h2>
          <p className="mt-1 text-xs text-[var(--text-body)]">
            {market === "wholesale"
              ? "Your own Services stock for this country."
              : "Platform drop-shipping stock for this country."}
            {specific ? " Orders with none of these products are ignored." : null}
          </p>
        </header>
      </div>

      <div role="radiogroup" aria-label={t("col.products")} className="flex flex-wrap gap-4">
        {[false, true].map((opt) => (
          <label key={String(opt)} className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="radio"
              name="productScope"
              checked={specific === opt}
              onChange={() => onSpecificChange(opt)}
              className="h-4 w-4 accent-primary-500"
            />
            {t(opt ? "integ.specificProducts" : "integ.allProducts")}
          </label>
        ))}
      </div>

      {!specific ? null : !countryId ? (
        // Not an empty list — an empty list would read as "you have no
        // products", which is a different and alarming statement.
        <p className="text-xs text-[var(--text-body)]">
          Pick a country first to see what can be attached.
        </p>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Search products"
              value={search}
              placeholder="SKU code or product title…"
              onChange={(e) => setSearch(e.target.value)}
            />
            {loading ? <Spinner /> : null}
          </div>

          {value.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                Attached ({value.length})
              </span>
              <div className="flex flex-wrap gap-1">
                {value.map((id) => {
                  const sku = known.get(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        onChange(value.filter((existing) => existing !== id))
                      }
                      className="max-w-[220px] truncate rounded-full border border-[var(--border)] px-2 py-1 text-xs hover:border-danger hover:text-danger"
                      // Merchants read products by title, never by SKU — the
                      // code is a background lookup key, not something a human
                      // recognizes at a glance. The raw id is the fallback
                      // ONLY: a selection loaded from the server before its
                      // row has arrived must still be removable by something.
                      title={sku ? `${sku.productTitle || sku.code} — Remove` : "Remove"}
                    >
                      {sku ? sku.productTitle || sku.code : id} ×
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="max-h-80 overflow-y-auto rounded-lg border border-[var(--border)]">
            {results.length === 0 && !loading ? (
              <p className="p-3 text-xs text-[var(--text-body)]">
                {!suggestBeforeTyping && !search
                  ? "Start typing a SKU code or product title to search."
                  : search
                    ? "No products match that search."
                    : market === "wholesale"
                      ? "You have no Services stock in this country yet."
                      : "No drop-shipping stock available in this country."}
              </p>
            ) : (
              <ul>
                {results.map((sku) => {
                  const on = selected.has(sku.skuId);
                  return (
                    <li key={sku.skuId}>
                      <button
                        type="button"
                        onClick={() => toggle(sku)}
                        className={`group flex w-full items-center gap-3 border-b border-[var(--border)] px-3 py-2 text-start text-sm last:border-0 ${
                          on ? "bg-[var(--surface-2)]" : "hover:bg-[var(--surface-2)]"
                        }`}
                        aria-pressed={on}
                      >
                        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-xs border border-[var(--border)] bg-[var(--surface-2)]">
                          {sku.thumbnail ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={sku.thumbnail}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
                                <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.6" />
                                <circle cx="9" cy="10" r="1.6" fill="currentColor" />
                                <path d="m4 17 5-5 4 4 3-3 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </span>
                          )}
                        </span>

                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-medium">
                            {sku.productTitle || sku.code}
                          </span>
                          <span className="truncate text-xs text-[var(--text-body)]">
                            {sku.code}
                            {sku.varietyLabel ? ` · ${sku.varietyLabel}` : ""}
                          </span>
                        </span>

                        <span
                          aria-hidden="true"
                          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 transition ${
                            on
                              ? "border-primary-600 bg-primary-600 text-white"
                              : "border-[var(--border)] text-transparent group-hover:border-primary-400 group-hover:text-primary-400"
                          }`}
                        >
                          <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor">
                            <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z" />
                          </svg>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {results.length > 0 && (
            <p className="text-xs text-[var(--text-body)]">
              Showing the first {results.length} matches — narrow the search to
              find more.
            </p>
          )}
        </>
      )}
    </section>
  );
}

const MARKET_OPTIONS: IntegrationMarket[] = ["dropshipping", "wholesale"];

/**
 * Two stacked cards standing in for a radio group — a plain `<select>` hides
 * that this choice reshapes the whole picker below it (platform stock vs.
 * your own), so it gets a wider, harder-to-miss control instead.
 */
function MarketToggle({
  value,
  onChange,
  locked,
  t,
}: {
  value: IntegrationMarket;
  onChange: (m: IntegrationMarket) => void;
  locked: boolean;
  t: (k: MessageKey) => string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={t("col.market")}
      className="grid h-full grid-cols-2 gap-1 rounded-xl border-2 border-[var(--border)] p-1"
    >
      {MARKET_OPTIONS.map((opt) => {
        const on = value === opt;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={locked}
            onClick={() => onChange(opt)}
            className={`flex items-center justify-center rounded-lg text-sm font-semibold transition ${
              on
                ? "bg-primary-500 text-white shadow-sm"
                : "text-[var(--text-body)] hover:bg-[var(--surface-2)]"
            } ${locked ? "cursor-not-allowed opacity-60" : ""}`}
          >
            {t(MARKET_LABEL[opt])}
          </button>
        );
      })}
    </div>
  );
}
