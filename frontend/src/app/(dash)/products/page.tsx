"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import {
  ChipRow,
  DateCell,
  FlagCell,
  Num,
  EditIcon,
  Pill,
  TrashIcon,
  TwoLine,
} from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchProducts, type AdminProductRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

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
  const router = useAppRouter();
  const remove = useRowDialog<AdminProductRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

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
    <>
    <DataTable<AdminProductRow>
      title={t("page.products")}
      exportKind="products"
      columns={columns}
      filters={filters}
      rowKey={(p) => p.id}
      load={fetchProducts}
      refreshKey={refreshKey}
      headerActions={[
        { key: "add", label: t("act.addProduct"), href: "/products/create", permission: "products.manage" },
        // Editing a product is now THREE pages behind three grants (see
        // ProductNav). The row action lands on the first of them, so it is
        // gated on that page's grant and the nav hides whichever of the other
        // two this user does not hold.
        // The public catalog is its own Next app on the products subdomain, so
        // this leaves the dashboard rather than routing within it.
        { key: "market", label: t("act.marketplace"), href: PRODUCTS_URL, variant: "outline" },
      ]}
      rowActions={[
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary",
          // A route, not a dialog — the form is six steps and has to survive a
          // reload. See ProductForm for the rule.
          onSelect: (p) => router.push(`/products/${p.id}/edit`),
          permission: "products.manage",
        },
        {
          key: "delete",
          label: t("act.delete"),
          icon: <TrashIcon />,
          tone: "danger",
          // Archiving a product cascades to its offers and SKUs in one batch —
          // the dialog shows that count before confirming. Its own grant since
          // the split: retiring a product and editing one are different calls.
          onSelect: remove.show,
          permission: "products.delete",
        },
      ]}
      />

      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="product"
        id={remove.row?.id ?? null}
        name={remove.row?.title}
        onDone={refresh}
      />
    </>
  );
}
