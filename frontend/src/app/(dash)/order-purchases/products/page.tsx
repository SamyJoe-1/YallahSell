"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { CountryFlag } from "@/lib/flag";
import { notify } from "@/lib/notify";
import { fetchCategories, fetchProductPrivateLink } from "@/lib/api/admin";
import { fetchPurchaseProducts, startPurchaseExport, type PurchaseKind, type PurchaseProductRow } from "@/lib/api/purchases";
import { DataTable } from "@/components/table/DataTable";
import { ChipRow, EditIcon, EyeIcon, Num, Pill, TwoLine } from "@/components/table/cells";
import type { Column, FilterDef, FilterOption } from "@/components/table/types";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Icon } from "@/components/shell/icons";
import { ProductListedCell } from "@/app/(dash)/products/product-stats-cells";
import { PricingDialog } from "@/components/purchases/PricingDialog";
import { Cover, ExportMenu, Name, PageHead, ltr, money, useCountryName, usePurchaseOptions } from "@/components/purchases/ui";

const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";
const KINDS: PurchaseKind[] = ["dropshipping", "service", "cold"];

/** Same two doors as All Products: public page, or the signed private link when hidden. */
async function openProduct(p: PurchaseProductRow): Promise<void> {
  if (p.availability) {
    window.open(`${PRODUCTS_URL}/product/${p.slug}`, "_blank", "noopener");
    return;
  }
  const tab = window.open("", "_blank");
  if (!tab) return;
  tab.opener = null;
  try {
    tab.location.href = `${PRODUCTS_URL}${await fetchProductPrivateLink(p.id)}`;
  } catch (e) {
    tab.close();
    notify.error(e instanceof Error ? e.message : "Could not open the product link.");
  }
}

export default function PurchaseProductsPage() {
  const view = useSearchParams().get("view");
  const type = KINDS.find((k) => k === view);
  // Keyed: another type is another list, on its first page.
  return <ProductsTable key={type ?? "all"} type={type} />;
}

function ProductsTable({ type }: { type?: PurchaseKind }) {
  const { t, locale } = useI18n();
  const router = useAppRouter();
  const nameOf = useCountryName();
  const options = usePurchaseOptions();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [count, setCount] = React.useState<number | null>(null);
  // What Export sends. Set before the rows arrive, so it never lags behind the page.
  const [query, setQuery] = React.useState<URLSearchParams | null>(null);
  const [categories, setCategories] = React.useState<FilterOption[]>([]);
  const pricing = useRowDialog<PurchaseProductRow>();

  React.useEffect(() => {
    fetchCategories(new URLSearchParams({ page: "1", perPage: "100" }))
      .then((r) => setCategories(r.rows.map((c) => ({ value: String(c.id), label: c.nameEn }))))
      .catch(() => undefined);
  }, []);

  const load = React.useCallback(
    async (q: URLSearchParams) => {
      if (type) q.set("type", type);
      setQuery(q);
      const res = await fetchPurchaseProducts(q);
      setCount(res.pageInfo.total);
      return res;
    },
    [type],
  );

  const columns = React.useMemo<Array<Column<PurchaseProductRow>>>(
    () => [
      { key: "id", label: t("col.id"), sortable: true, width: "5rem", render: (p) => <Num>{p.id}</Num> },
      {
        key: "name",
        label: t("col.name"),
        sortable: true,
        primary: true,
        render: (p) => {
          const title = (locale === "ar" && p.titleAr) || p.title;
          return (
            <span className="flex items-center gap-2.5">
              <Cover src={p.thumbnail} alt={title} size={36} />
              <TwoLine
                primary={<Name className="max-w-[18rem]">{title}</Name>}
                secondary={p.categoryName ?? "—"}
              />
            </span>
          );
        },
      },
      {
        key: "markets",
        label: t("col.markets"),
        render: (p) =>
          p.markets.length ? (
            <ChipRow items={p.markets.map((m) => ({ key: m.code, title: nameOf(m), node: <CountryFlag code={m.code} size={20} /> }))} />
          ) : (
            "—"
          ),
      },
      {
        key: "sku",
        label: t("col.sku"),
        render: (p) => (
          <span className="flex flex-col items-start gap-1">
            <span className="font-medium">{p.skuCode ?? "—"}</span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              {/* The server lists approved products only. */}
              <ProductListedCell status="accepted_admin" availability={p.availability} t={t} />
              {p.skuCode && <Pill tone={p.skuStock > 0 ? "info" : "danger"}>{t("pur.stockN", { n: p.skuStock })}</Pill>}
            </span>
          </span>
        ),
      },
      {
        key: "price",
        label: t("col.price"),
        render: (p) =>
          p.price ? (
            <span className="flex items-center gap-1.5">
              <span className="flex flex-col items-start gap-1">
                {p.price.buying && <Pill tone="warning" title={t("pur.buying")}>{money(p.price.buying, p.price.buyingCurrency)}</Pill>}
                {p.price.selling && <Pill tone="success" title={t("pur.selling")}>{money(p.price.selling, p.price.sellingCurrency)}</Pill>}
              </span>
              {p.pricesCount > 1 && (
                <button type="button" onClick={() => pricing.show(p)} title={t("pur.pricing")}>
                  <Pill>{ltr(`+${p.pricesCount - 1}`)}</Pill>
                </button>
              )}
            </span>
          ) : (
            "—"
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pricing.show` never changes
    [t, locale, nameOf],
  );

  const filters = React.useMemo<FilterDef[]>(
    () => [
      { key: "search", label: t("pur.search"), kind: "search" },
      { key: "categoryIds", label: t("col.category"), kind: "multiselect", options: categories },
      {
        key: "countryCode",
        label: t("pur.market"),
        kind: "select",
        searchable: true,
        options: options.countries.map((c) => ({ value: c.code, label: nameOf(c) })),
      },
      {
        key: "supplierId",
        label: t("pur.supplier"),
        kind: "select",
        searchable: true,
        options: options.suppliers.map((s) => ({ value: String(s.id), label: s.name })),
      },
      { key: "priced", label: t("pur.hasPrice"), kind: "bool" },
      { key: "inStock", label: t("pur.inStock"), kind: "bool" },
    ],
    [t, categories, options, nameOf],
  );

  const title = type ? `${t("nav.products")}: ${t(`pur.kind.${type}`)}` : t("nav.products");
  return (
    <>
      <PageHead title={title} count={count} />
      <DataTable<PurchaseProductRow>
        title={title}
        hideHeader
        toolbarEnd={<ExportMenu excelOnly disabled={!query} start={(f) => startPurchaseExport("exportPurchaseProducts", query!, f)} />}
        columns={columns}
        filters={filters}
        load={load}
        refreshKey={refreshKey}
        rowKey={(p) => String(p.id)}
        rowActions={[
          { key: "pricing", label: t("pur.pricing"), icon: <Icon name="coins" size={14} />, tone: "warning", permission: "purchases.prices.manage", onSelect: pricing.show },
          { key: "edit", label: t("act.edit"), icon: <EditIcon />, tone: "primary", permission: "products.manage", onSelect: (p) => router.push(`/products/${p.id}/edit`) },
          { key: "view", label: t("act.view"), icon: <EyeIcon />, tone: "success", onSelect: (p) => void openProduct(p) },
        ]}
      />
      <PricingDialog product={pricing.row} open={pricing.open} onClose={pricing.close} onChanged={() => setRefreshKey((k) => k + 1)} />
    </>
  );
}
