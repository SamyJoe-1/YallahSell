"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Select, type SelectOption } from "@/components/ui/Select";
import { CatalogProductCard } from "@/components/product/CatalogProductCard";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { fetchOrderMarketers } from "@/lib/api/orders";
import {
  fetchMarketplacePicks,
  fetchPickerFilters,
  saveMyProducts,
  type MarketplacePick,
  type MarketplacePickFilters,
} from "@/lib/api/admin-mutations";

/**
 * Merchant "Add product" — a MERCHANT-ONLY clone of the staff add flow, so
 * nothing about the admin screens moves.
 *
 *   Dropshipping (default): pick live marketplace products (rendered with the
 *     catalog's own card) and Save. They land in My Products as read-only
 *     "Marketplace" rows. Nothing else changes.
 *   Services: the product is NOT in the marketplace, so the merchant builds it
 *     from zero in the existing review-flow form (/products/create).
 */
type Tab = "drop" | "services";
const PER_PAGE = 24;

export default function MerchantAddProductPage() {
  const router = useAppRouter();
  const me = useDashboardUser();
  const { locale } = useI18n();
  const [tab, setTab] = React.useState<Tab>("drop");
  const [search, setSearch] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [country, setCountry] = React.useState("");
  const [filters, setFilters] = React.useState<MarketplacePickFilters>({
    categories: [],
    countries: [],
  });
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<MarketplacePick[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [saving, setSaving] = React.useState(false);
  // AGENCY: acts as one of ITS merchants (scoped list; server re-checks scope).
  const isAgency = me?.roleKey === "agency";
  const [merchantId, setMerchantId] = React.useState("");
  const [merchantChoices, setMerchantChoices] = React.useState<SelectOption[]>([]);
  React.useEffect(() => {
    if (!isAgency) return;
    fetchOrderMarketers("", 50)
      .then((r) => setMerchantChoices(r.map((m) => ({ value: m.id, label: m.label }))))
      .catch(() => undefined);
  }, [isAgency]);

  // Category / country options (the catalog's own facet document, cached).
  React.useEffect(() => {
    fetchPickerFilters(locale)
      .then(setFilters)
      .catch((e) => {
        // Was silent — an empty dropdown with no trace. Surface the real cause.
        console.error("[picker] merchantPickerFilters failed", e);
        setFilters({ categories: [], countries: [] });
      });
  }, [locale]);

  // Debounce the search box; any filter change goes back to page 1.
  React.useEffect(() => {
    const h = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(h);
  }, [search]);

  React.useEffect(() => {
    if (tab !== "drop") return;
    let alive = true;
    setLoading(true);
    fetchMarketplacePicks({ search: query, category, country, locale, page, perPage: PER_PAGE, merchantId })
      .then((r) => {
        if (!alive) return;
        setRows(r.rows);
        setTotal(r.total);
      })
      .catch((e: unknown) => {
        if (alive) notify.error(friendlyMessage(e).message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [tab, query, category, country, locale, page, merchantId]);

  const categoryOptions: SelectOption[] = React.useMemo(
    () => filters.categories.map((c) => ({ value: c.slug, label: c.name })),
    [filters.categories],
  );
  const countryOptions: SelectOption[] = React.useMemo(
    () => filters.countries.map((c) => ({ value: c.code, label: c.name })),
    [filters.countries],
  );

  if (me && !(me.permissions ?? []).includes("products.request")) {
    return (
      <p className="p-6 text-sm text-[var(--text-muted)]">
        You do not have access to this page.
      </p>
    );
  }

  const toggle = (id: string): void =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = (): void => {
    if (isAgency && !merchantId) {
      notify.error("Choose the merchant first.");
      return;
    }
    setSaving(true);
    saveMyProducts([...picked].map(Number), merchantId)
      .then((n) => {
        notify.success(`${n} product(s) added to My Products.`);
        router.push("/products");
      })
      .catch((e: unknown) => notify.error(friendlyMessage(e).message))
      .finally(() => setSaving(false));
  };

  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div className="flex flex-col gap-4 pb-24 sm:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Add product</h1>
        {isAgency && (
          <div className="min-w-64">
            <Select
              aria-label="Merchant"
              placeholder="Choose the merchant…"
              options={merchantChoices}
              value={merchantChoices.find((o) => o.value === merchantId) ?? null}
              onChange={(o: SelectOption | null) => {
                setMerchantId(o?.value ?? "");
                setPicked(new Set());
              }}
              onInputChange={(q: string) => {
                fetchOrderMarketers(q, 50)
                  .then((r) => setMerchantChoices(r.map((m) => ({ value: m.id, label: m.label }))))
                  .catch(() => undefined);
              }}
            />
          </div>
        )}
        <div
          role="tablist"
          className="inline-flex rounded-[var(--radius-md)] border border-[var(--border)] p-0.5"
        >
          {(["drop", "services"] as const).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={
                "rounded-[var(--radius-sm)] px-4 py-1.5 text-sm font-medium transition-colors " +
                (tab === k
                  ? "bg-primary-600 text-white"
                  : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]")
              }
            >
              {k === "drop" ? "Dropshipping" : "Services"}
            </button>
          ))}
        </div>
      </div>

      {tab === "services" ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-6">
          <p className="text-sm font-medium">
            This product must not already exist in the marketplace.
          </p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            If you are adding a product, it is new to our catalog, so you fill it in from zero.
            It goes to our team for review before it is public. If it is already a Dropshipping
            product, switch to the Dropshipping tab and pick it instead.
          </p>
          <Button className="mt-4" size="sm" onClick={() => router.push("/products/create")}>
            I understand, create a new product
          </Button>
        </div>
      ) : (
        <>
          {/* Filters: stacked on phones, one row from sm up. */}
          <div className="grid grid-cols-1 gap-2 sm:max-w-4xl sm:grid-cols-[minmax(0,1fr)_14rem_14rem]">
            <input
              type="search"
              inputMode="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, SKU or product ID"
              className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              aria-label="Search marketplace products by name, SKU or product ID"
            />
            <Select
              aria-label="Category"
              placeholder="All categories"
              isClearable
              options={categoryOptions}
              value={categoryOptions.find((o) => o.value === category) ?? null}
              onChange={(o) => {
                setCategory(o?.value ?? "");
                setPage(1);
              }}
            />
            <Select
              aria-label="Country"
              placeholder="All countries"
              isClearable
              options={countryOptions}
              value={countryOptions.find((o) => o.value === country) ?? null}
              onChange={(o) => {
                setCountry(o?.value ?? "");
                setPage(1);
              }}
            />
          </div>

          {/* Save bar: pinned to the bottom edge on phones so it is always in reach. */}
          <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:static sm:z-auto sm:justify-start sm:border-0 sm:bg-transparent sm:p-0">
            <span className="text-sm text-[var(--text-muted)]">
              {picked.size} selected · {total} products
            </span>
            <Button
              size="sm"
              disabled={picked.size === 0 || saving}
              loading={saving}
              onClick={save}
            >
              Save to My Products
            </Button>
          </div>

          {loading ? (
            <p className="text-sm text-[var(--text-muted)]">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No products found.</p>
          ) : (
            // Catalog card size at any width: 2 columns on phones, then as many
            // ~200-260px cards as fit (the dashboard is wider than the catalog's
            // content column, so a fixed 4-column grid made the cards huge).
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] sm:gap-4">
              {rows.map((r) => (
                <li key={r.card.id}>
                  <CatalogProductCard
                    product={r.card}
                    selected={picked.has(r.card.id)}
                    disabled={r.saved}
                    badgeNote={r.saved ? "In My Products" : undefined}
                    onSelect={() => toggle(r.card.id)}
                  />
                </li>
              ))}
            </ul>
          )}

          {pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-[var(--text-muted)]">
                {page} / {pages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
