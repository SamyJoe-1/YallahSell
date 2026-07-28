"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import {
  ChipRow,
  DateCell,
  FlagCell,
  Num,
  Pill,
  TwoLine,
} from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchProducts, type AdminProductRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";

/**
 * Products list.
 *
 * Deliberately shallow: a product carries varieties, SKUs, media, cross-sells
 * and history, and none of that belongs in a row. The columns answer "which
 * product, where does it sell, is it live, what does it cost" — everything else
 * is one click away on the detail page. A table that tries to show a product
 * fully is a table nobody can scan.
 */
const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

export default function ProductsPage() {
  const { t } = useI18n();

  const columns: Array<Column<AdminProductRow>> = React.useMemo(
    () => [
      { key: "id",
        primary: true, label: t("col.id"), sortable: true, width: "5rem", render: (p) => <Num>{p.id}</Num> },
      {
        key: "title",
        sortable: true,
        label: t("col.product"),
        render: (p) => (
          <span className="flex items-center gap-2">
            {p.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element -- 32px list
              // thumbnail; next/image's wrapper and loader buy nothing here.
              <img src={p.thumbnail} alt="" width={32} height={32} className="h-8 w-8 rounded object-cover" />
            ) : (
              <span className="h-8 w-8 rounded bg-[var(--surface-muted)]" />
            )}
            <TwoLine primary={p.title} secondary={p.slug} />
          </span>
        ),
      },
      { key: "category", label: t("col.category"), secondary: true, render: (p) => p.categoryName ?? "—" },
      {
        key: "markets",
        sortable: true,
        label: t("col.markets"),
        render: (p) => (
          <ChipRow
            items={p.countryCodes.map((c) => ({
              key: c,
              title: c,
              node: <FlagCell code={c} />,
            }))}
          />
        ),
      },
      { key: "skus", label: t("col.skus"), align: "end", render: (p) => <Num>{p.skuCount}</Num> },
      {
        key: "stock",
        label: t("col.stock"),
        align: "end",
        render: (p) =>
          p.availableUnits > 0 ? (
            <Num>{p.availableUnits}</Num>
          ) : (
            <Pill tone="danger">0</Pill>
          ),
      },
      {
        key: "price",
        label: t("col.price"),
        align: "end",
        secondary: true,
        render: (p) =>
          p.fromPrice ? <Num>{`${p.fromPrice} ${p.currencyCode ?? ""}`}</Num> : <span>—</span>,
      },
      {
        key: "listed",
        sortable: true,
        label: t("col.listed"),
        render: (p) =>
          p.availability ? (
            <Pill tone="success">{t("common.yes")}</Pill>
          ) : (
            <Pill tone="neutral">{t("common.no")}</Pill>
          ),
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.created"),
        secondary: true,
        render: (p) => <DateCell iso={p.createdAt} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "title, slug, code…" },
      { key: "countryCode", label: t("col.country"), kind: "select", searchable: true, options: [] },
      { key: "availability", label: t("col.listed"), kind: "bool" },
      { key: "inStock", label: t("col.stock"), kind: "bool" },
    ],
    [t],
  );

  return (
    <DataTable<AdminProductRow>
      title={t("page.products")}
      exportKind="products"
      columns={columns}
      filters={filters}
      rowKey={(p) => p.id}
      load={fetchProducts}
      headerActions={[
        { key: "add", label: t("act.addProduct"), href: "/products/create", permission: "products.manage" },
        // The public catalog is its own Next app on the products subdomain, so
        // this leaves the dashboard rather than routing within it.
        { key: "market", label: t("act.marketplace"), href: PRODUCTS_URL, variant: "outline" },
      ]}
      // No rowActions yet — product edit is its own page, not a dialog, and
      // that form is still to be built. Dead buttons do not ship.

    />
  );
}
