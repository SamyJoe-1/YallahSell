"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Modal";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import {
  fetchIntegrationSkus,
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
  userId,
  value,
  onChange,
}: {
  countryId: number | null;
  market: IntegrationMarket;
  /** Admin only — whose stock to offer. Ignored for a merchant. */
  userId?: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t } = useI18n();
  const [search, setSearch] = React.useState("");
  const [results, setResults] = React.useState<IntegrationSku[]>([]);
  const [loading, setLoading] = React.useState(false);
  /** skuId → row, so a chip survives leaving the current result page. */
  const [known, setKnown] = React.useState<Map<string, IntegrationSku>>(new Map());

  // Debounced: a query per keystroke against a SKU table is a scan generator,
  // and the picker is useful the moment typing pauses, not before.
  React.useEffect(() => {
    if (!countryId) {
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
  }, [countryId, market, userId, search]);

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
      <header>
        <h2 className="text-sm font-semibold">{t("col.products")}</h2>
        <p className="mt-1 text-xs text-[var(--text-body)]">
          {market === "wholesale"
            ? "Your own wholesale stock for this country."
            : "Platform drop-shipping stock for this country."}{" "}
          Orders naming any other SKU are ignored.
        </p>
      </header>

      {!countryId ? (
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
                      className="rounded-full border border-[var(--border)] px-2 py-1 text-xs hover:border-danger hover:text-danger"
                      // The id is the fallback, not a blank chip: a selection
                      // loaded from the server before its row arrives must
                      // still be removable.
                      title="Remove"
                    >
                      {sku ? sku.code : id} ×
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-xs text-warning">
              Nothing attached yet — this connection would discard every order it
              receives.
            </p>
          )}

          <div className="max-h-72 overflow-y-auto rounded-lg border border-[var(--border)]">
            {results.length === 0 && !loading ? (
              <p className="p-3 text-xs text-[var(--text-body)]">
                {search
                  ? "No products match that search."
                  : market === "wholesale"
                    ? "You have no wholesale stock in this country yet."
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
                        className={`flex w-full items-center justify-between gap-3 border-b border-[var(--border)] px-3 py-2 text-start text-sm last:border-0 ${
                          on ? "bg-[var(--surface-2)]" : "hover:bg-[var(--surface-2)]"
                        }`}
                        aria-pressed={on}
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate font-medium">
                            {sku.productTitle || sku.code}
                          </span>
                          <span className="truncate text-xs text-[var(--text-body)]">
                            {sku.code}
                            {sku.varietyLabel ? ` · ${sku.varietyLabel}` : ""}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {/* Zero stock is attachable on purpose — a restock is
                              routine and re-editing every connection after one
                              would be busywork. Flagged so it is a choice. */}
                          {sku.stock === 0 ? (
                            <Pill tone="warning">no stock</Pill>
                          ) : (
                            <span className="text-xs text-[var(--text-body)]">
                              {sku.stock}
                            </span>
                          )}
                          {on ? <Pill tone="success">attached</Pill> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <p className="text-xs text-[var(--text-body)]">
            Showing the first {results.length} matches — narrow the search to
            find more.
          </p>
        </>
      )}
    </section>
  );
}
