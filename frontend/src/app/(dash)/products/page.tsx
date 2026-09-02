"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import {
  ChipRow,
  DateCell,
  EyeIcon,
  FlagCell,
  Num,
  EditIcon,
  Pill,
  TrashIcon,
  TwoLine,
} from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import {
  fetchMerchantOptions,
  fetchProducts,
  type AdminProductRow,
  type MerchantOption,
} from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { PricingDialog } from "./PricingDialog";
import { useDashboardUser } from "@/components/shell/DashboardShell";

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

/** Local, like the icons on /users — the shared cells module carries only the ones every table uses. */
function TagIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M20.6 13.4 12 22l-9-9V4h9l8.6 8.6a2 2 0 0 1 0 2.8Z" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </svg>
  );
}

export default function ProductsPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const remove = useRowDialog<AdminProductRow>();
  const pricing = useRowDialog<AdminProductRow>();
  const me = useDashboardUser();
  // The dialog opens for anyone who may VIEW a product and is read-only without
  // the money grant — the same split the Markets & SKUs page already makes.
  // Gating the whole action on `products.pricing` would hide from a supervisor
  // the very numbers he is asked about on the phone.
  const canPrice = (me?.permissions ?? []).includes("products.pricing");
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const bulkArchive = useBulkArchive<AdminProductRow>({
    entity: "product",
    permission: "products.delete",
    onDone: refresh,
  });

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
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "Searching..." },
      { key: "countryCode", label: t("col.country"), kind: "select", searchable: true, options: [] },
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
        kind: "select",
        searchable: true,
        options: merchants.map((m) => ({ value: m.id, label: m.label })),
      },
      { key: "availability", label: t("col.listed"), kind: "bool" },
      { key: "inStock", label: t("col.stock"), kind: "bool" },
    ],
    [t, merchants],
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
      bulkActions={[bulkArchive.action]}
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
          // Open the product's public storefront page. No permission gate —
          // anyone who can see the list can look at what's live. It is live
          // only at `accepted_admin` AND drop-shipping (a wholesale-only
          // product has no storefront page, see publicProductSql); any other
          // state renders the button disabled with an "under review" tooltip
          // rather than 404-ing a new tab.
          key: "view",
          label: t("act.view"),
          icon: <EyeIcon />,
          tone: "success",
          disabled: (p) => !(p.status === "accepted_admin" && p.isDropshipping),
          title: (p) =>
            p.status === "accepted_admin" && p.isDropshipping
              ? undefined
              : t("act.viewUnderReview"),
          onSelect: (p) =>
            window.open(`${PRODUCTS_URL}/product/${p.slug}`, "_blank", "noopener"),
        },
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary",
          // Into the shared "Options" overflow, same as /users. View and Delete
          // stay inline — the two things a row is looked at and retired with;
          // Edit and Pricing sit one click deeper.
          menu: true,
          // A route, not a dialog — the form is six steps and has to survive a
          // reload. See ProductForm for the rule.
          onSelect: (p) => router.push(`/products/${p.id}/edit`),
          permission: "products.manage",
        },
        {
          key: "pricing",
          label: "Pricing",
          icon: <TagIcon />,
          tone: "info",
          menu: true,
          // `products.view`, not `products.pricing`: the dialog is read-only
          // without the money grant and shows nothing the product page does
          // not already. `saveProductPricing` is where the write is gated.
          permission: "products.view",
          onSelect: pricing.show,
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

      <PricingDialog
        open={pricing.open}
        onClose={pricing.close}
        productId={pricing.row ? Number(pricing.row.id) : null}
        productTitle={pricing.row?.title}
        canEdit={canPrice}
      />

      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="product"
        id={remove.row?.id ?? null}
        name={remove.row?.title}
        onDone={refresh}
      />
      {bulkArchive.dialog}
    </>
  );
}
