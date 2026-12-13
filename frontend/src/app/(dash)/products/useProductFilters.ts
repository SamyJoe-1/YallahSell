"use client";

import * as React from "react";
import type { FilterDef } from "@/components/table/types";
import {
  fetchCountries,
  fetchMerchantOptions,
  fetchTraders,
  type AdminCountryRow,
  type AdminTraderRow,
  type MerchantOption,
} from "@/lib/api/admin";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { fetchProductForm } from "@/lib/api/products";
import { hasMerchantActions } from "@/lib/dashboard-kind";
import { useI18n } from "@/lib/i18n";
import { useDashboardUser } from "@/components/shell/DashboardShell";

/** The Products filters — shared by All Products and the Export Center. */
export function useProductFilters(): FilterDef[] {
  const { t } = useI18n();
  const me = useDashboardUser();
  const isMerchant = hasMerchantActions(me?.roleKey);

  // The merchant filter's options. Loaded once from the product form's lookup
  // bundle, which already serves this exact list (and is cached server-side) —
  // a second endpoint for the same question would be a second thing to keep in
  // agreement with who may own wholesale stock.
  const [merchants, setMerchants] = React.useState<MerchantOption[]>([]);
  React.useEffect(() => {
    fetchMerchantOptions()
      .then(setMerchants)
      .catch(() => setMerchants([]));
  }, []);

  // The filter box itself is server-searched (id, name, username, phone,
  // email) — the preloaded list above is capped at 500 and can only be
  // matched against its label text. A caller without `orders.viewAll` gets
  // rejected by that query, so they fall back to filtering the preloaded list.
  const merchantLabels = React.useRef(new Map<string, string>());
  const loadMerchants = React.useCallback(
    async (q: string) => {
      const remember = (id: string, label: string) => {
        merchantLabels.current.set(id, label);
        return { value: id, label };
      };
      try {
        const rows = await fetchOrderMarketers(q);
        return rows.map((m) => remember(m.id, m.label));
      } catch {
        const ql = q.trim().toLowerCase();
        return merchants
          .filter((m) => !ql || m.label.toLowerCase().includes(ql))
          .slice(0, 50)
          .map((m) => remember(m.id, m.label));
      }
    },
    [merchants],
  );

  // The country filter's options. Same source the Countries page and the
  // margin-profile form use — a handful of rows, cached server-side. The
  // products list backend filters on ISO code (`countryCode`), so that is the
  // option value.
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q)
      .then((p) => setCountries(p.rows))
      .catch(() => setCountries([]));
  }, []);

  // The category filter's options. The product form's lookup bundle already
  // serves the category list (cached server-side, 30d reference tier).
  const [categories, setCategories] = React.useState<Array<{ id: number; label: string }>>([]);
  React.useEffect(() => {
    fetchProductForm()
      .then((f) => setCategories(f.categories))
      .catch(() => setCategories([]));
  }, []);

  // The trader filter's options. Same shallow, cached-server-side list the
  // Traders page itself renders.
  const [traders, setTraders] = React.useState<AdminTraderRow[]>([]);
  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchTraders(q)
      .then((p) => setTraders(p.rows))
      .catch(() => setTraders([]));
  }, []);

  const filters: FilterDef[] = React.useMemo(() => {
    const search: FilterDef = {
      key: "search",
      label: t("table.filters"),
      kind: "search",
      placeholder: "Search by name, SKU or product ID",
    };
    const country: FilterDef = {
      key: "countryCode",
      label: t("col.country"),
      kind: "select",
      searchable: true,
      options: countries.map((c) => ({ value: c.code, label: c.name })),
    };
    const category: FilterDef = {
      key: "categoryId",
      label: t("col.category"),
      kind: "tagselect",
      options: categories.map((c) => ({ value: String(c.id), label: c.label })),
    };
    const stock: FilterDef = { key: "inStock", label: t("col.stock"), kind: "bool" };
    const ordered: FilterDef = { key: "hasOrders", label: t("col.hasOrders"), kind: "bool" };

    // Merchant: Search + Country + Category + Stock + Date (the date range is
    // the table's own control, enabled via `showDate` below). Nothing about sale
    // type, "which merchant", or listed/unlisted — those are staff questions.
    if (isMerchant) {
      // 127 — an agency sees its merchants' products: add the (scoped) merchant filter.
      if (me?.roleKey === "agency") {
        const merchant: FilterDef = {
          key: "merchantId",
          label: t("col.merchant"),
          kind: "asyncselect",
          loadOptions: loadMerchants,
          resolveLabel: (v) => merchantLabels.current.get(v),
          placeholder: t("col.merchant"),
        };
        return [search, merchant, country, category, stock, ordered];
      }
      return [search, country, category, stock, ordered];
    }

    return [
      search,
      country,
      category,
      // A Both product matches EITHER value — the server reads the flag, not an
      // enum, so "wholesale" means `is_wholesale = 1` rather than "wholesale
      // only". Filtering to "wholesale" and not seeing a Both product would be
      // the surprising answer, not the strict one.
      {
        key: "saleType",
        label: t("col.saleType"),
        kind: "select",
        options: [
          { value: "dropshipping", label: t("cell.dropshipping") },
          { value: "wholesale", label: t("cell.wholesale") },
        ],
      },
      // "This merchant's products" — products carrying at least one live
      // wholesale SKU of his. Searchable because the list is people.
      {
        key: "merchantId",
        label: t("col.merchant"),
        kind: "asyncselect",
        loadOptions: loadMerchants,
        resolveLabel: (v) =>
          merchantLabels.current.get(v) ?? merchants.find((m) => m.id === v)?.label,
        placeholder: t("col.merchant"),
      },
      // "Products this trader is assigned to" — the product-level assignment
      // from step 1's checklist, not a per-SKU one.
      {
        key: "traderId",
        label: t("nav.traders"),
        kind: "tagselect",
        options: traders.map((tr) => ({ value: String(tr.id), label: `${tr.code} · ${tr.name}` })),
      },
      // One Status filter: the approval pipeline (moderator / call center /
      // admin, plus their rejections) AND the post-approval Listed / Hidden.
      {
        key: "status",
        label: t("col.status"),
        kind: "select",
        options: [
          { value: "moderator_approval", label: "Moderator approval" },
          { value: "rejected_moderator", label: "Rejected by moderator" },
          { value: "callcenter_approval", label: "Call center approval" },
          { value: "rejected_callcenter", label: "Rejected by call center" },
          { value: "admin_approval", label: "Admin approval" },
          { value: "rejected_admin", label: "Rejected by admin" },
          { value: "listed", label: t("col.listed") },
          { value: "hidden", label: t("status.hidden") },
        ],
      },
      stock,
      ordered,
    ];
  }, [t, merchants, loadMerchants, traders, countries, categories, isMerchant, me?.roleKey]);

  return filters;
}
