"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import { currencyLabel, symbolLabel } from "@/lib/currency";
import * as React from "react";
import Link from "next/link";
import { DataTable } from "@/components/table/DataTable";
import {
  ChipRow,
  DateCell,
  EyeIcon,
  Num,
  EditIcon,
  Pill,
  TrashIcon,
  TwoLine,
} from "@/components/table/cells";
import type { Column, FilterDef, HeaderAction, RowAction } from "@/components/table/types";
import {
  fetchCountries,
  fetchMerchantOptions,
  fetchProductPrivateLink,
  fetchProducts,
  fetchTraders,
  type AdminCountryRow,
  type AdminProductRow,
  type AdminTraderRow,
  type MerchantOption,
} from "@/lib/api/admin";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { fetchProductForm } from "@/lib/api/products";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useSearchParams } from "next/navigation";
import { useRowDialog } from "@/components/table/useRowDialog";
import { ImageZoom } from "@/components/ui/ImageZoom";
import { CopyUrlButton } from "@/components/product/CopyUrlButton";
import { ProductBulkDialog, type ProductBulkKind } from "./ProductBulkDialog";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { deleteMyProduct } from "@/lib/api/admin-mutations";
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

/** Slug shown in the row: hard cap at 30 chars, ellipsis past that. Full value
 *  stays in the `title` tooltip and in the copy-URL button. */
const SLUG_MAX = 30;
function clipSlug(slug: string): string {
  return slug.length > SLUG_MAX ? `${slug.slice(0, SLUG_MAX)}…` : slug;
}

/** Same hard-cap-plus-ellipsis pattern as `clipSlug`, for the Product (title)
 *  and Category columns — display only, the underlying value is untouched
 *  and the full text stays available in the `title` tooltip. */
const TITLE_MAX = 30;
const CATEGORY_MAX = 18;
const CREATOR_MAX = 22;
function clipText(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/** Local, like the icons on /users — the shared cells module carries only the ones every table uses. */
/**
 * Opens a product's storefront page.
 *
 *  • live (approved + shown) → the public `/product/<slug>`, synchronous.
 *  • approved but hidden     → the unlisted `/p/<token>` page. The token is
 *    signed server-side, so it has to be fetched first; the tab is opened
 *    BEFORE the await (a window.open after an await is popup-blocked) and
 *    pointed at the link once it arrives.
 */
async function openStorefront(p: AdminProductRow): Promise<void> {
  if (p.status !== "accepted_admin") return;
  if (p.availability) {
    window.open(`${PRODUCTS_URL}/product/${p.slug}`, "_blank", "noopener");
    return;
  }
  const tab = window.open("", "_blank");
  if (!tab) return;
  tab.opener = null;
  try {
    const path = await fetchProductPrivateLink(Number(p.id));
    tab.location.href = `${PRODUCTS_URL}${path}`;
  } catch (e) {
    tab.close();
    // Never a silent close: the tab flashing shut was indistinguishable from a
    // popup-blocker and hid the real cause.
    notify.error(e instanceof Error ? e.message : "Could not open the product link.");
  }
}

function TagIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M20.6 13.4 12 22l-9-9V4h9l8.6 8.6a2 2 0 0 1 0 2.8Z" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </svg>
  );
}

function BoxIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m3 8 9 5 9-5M12 13v8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FlagIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 22V4c4-2 8 2 12 0v10c-4 2-8-2-12 0" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Merchant My Products: Source + Markets + Category in ONE "Market" column.
 *   line 1: Source pill (Marketplace / Services) + category name
 *   line 2: each market as flag + country name
 * Staff keep the three separate columns.
 */
const MERCHANT_MARKET_COLUMN: Column<AdminProductRow> = {
  key: "market",
  label: "Market",
  render: (p) => (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2">
        {p.source === "marketplace" ? (
          <Pill tone="info">Marketplace</Pill>
        ) : (
          <Pill tone="success">Services</Pill>
        )}
        {p.categoryName && (
          <span className="truncate text-xs text-[var(--text-muted)]" title={p.categoryName}>
            {p.categoryName}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {p.markets.map((m) => (
          <span
            key={m.code}
            title={m.name}
            className="inline-flex items-center gap-1 text-xs font-medium"
          >
            {m.flagSvg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={m.flagSvg}
                alt=""
                width={20}
                height={15}
                className="h-[15px] w-5 rounded-[3px] object-cover ring-1 ring-black/10 dark:ring-white/15"
              />
            ) : (
              <span className="font-semibold">{m.code}</span>
            )}
            {m.name}
          </span>
        ))}
      </div>
    </div>
  ),
};

/**
 * Merchant My Products: one simple Status. `accepted_admin` → Active, anything
 * else (in review or rejected) → Pending. Placed after Price.
 */
const MERCHANT_STATUS_COLUMN: Column<AdminProductRow> = {
  key: "merchantStatus",
  label: "Status",
  render: (p) =>
    p.status === "accepted_admin" ? (
      <Pill tone="success">Active</Pill>
    ) : (
      <Pill tone="warning">Pending</Pill>
    ),
};

export default function ProductsPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const remove = useRowDialog<AdminProductRow>();
  const pricing = useRowDialog<AdminProductRow>();
  const myDelete = useRowDialog<AdminProductRow>();
  const urlParams = useSearchParams();
  const me = useDashboardUser();
  // A MERCHANT sees a deliberately reduced Products screen: only his own
  // products (forced server-side in `adminProducts`), a four-field filter bar,
  // three inline actions, and an Add that routes into the review pipeline.
  // Every branch below is `isMerchant ? merchantThing : <exactly what shipped>`
  // — no staff role's screen changes by a pixel.
  const isMerchant = hasMerchantActions(me?.roleKey);
  // The dialog opens for anyone who may VIEW a product and is read-only without
  // the money grant — the same split the Markets & SKUs page already makes.
  // Gating the whole action on `products.pricing` would hide from a supervisor
  // the very numbers he is asked about on the phone.
  const canPrice = (me?.permissions ?? []).includes("products.pricing");
  const canViewProfiles = (me?.permissions ?? []).includes("users.view");
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  // Bulk actions (staff only): delete skips Live/Hidden products server-side;
  // the two moves run each product through the normal approval-gate check.
  const [bulk, setBulk] = React.useState<{ kind: ProductBulkKind; ids: number[] } | null>(null);
  const bulkActions = React.useMemo(
    () => [
      {
        key: "bulk-delete",
        label: "Delete",
        tone: "danger" as const,
        permission: "products.delete",
        onSelect: (rows: AdminProductRow[]) =>
          setBulk({ kind: "delete", ids: rows.map((r) => Number(r.id)) }),
      },
      {
        key: "bulk-pending",
        label: "Move to pending",
        permission: "products.view",
        onSelect: (rows: AdminProductRow[]) =>
          setBulk({ kind: "pending", ids: rows.map((r) => Number(r.id)) }),
      },
      {
        key: "bulk-live",
        label: "Move to live",
        permission: "products.view",
        onSelect: (rows: AdminProductRow[]) =>
          setBulk({ kind: "live", ids: rows.map((r) => Number(r.id)) }),
      },
    ],
    [],
  );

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
              <ImageZoom
                src={p.thumbnail}
                alt={p.title}
                width={32}
                height={32}
                className="h-8 w-8 rounded object-cover"
              />
            ) : (
              <span className="h-8 w-8 rounded bg-[var(--surface-muted)]" />
            )}
            <TwoLine
              primary={<span title={p.title}>{clipText(p.title, TITLE_MAX)}</span>}
              secondary={
                // Slug + copy-URL only when the product actually has a public
                // storefront page — same gate as the "View" row action
                // (accepted_admin AND shown/`availability`). For a pending or
                // hidden product there is no URL to copy, so the line is
                // dropped rather than handing out a link that 404s.
                p.status === "accepted_admin" && p.availability ? (
                  <span className="inline-flex items-center gap-1">
                    <span className="truncate" title={p.slug}>{clipSlug(p.slug)}</span>
                    <CopyUrlButton url={`${PRODUCTS_URL}/product/${p.slug}`} />
                  </span>
                ) : undefined
              }
            />
          </span>
        ),
      },
      {
        key: "category",
        label: t("col.category"),
        secondary: true,
        render: (p) =>
          p.categoryName ? (
            <span title={p.categoryName}>{clipText(p.categoryName, CATEGORY_MAX)}</span>
          ) : (
            "—"
          ),
      },
      {
        key: "markets",
        sortable: true,
        label: t("col.markets"),
        // Flag only — the code is noise once the mark is recognisable. The
        // country name rides in the tooltip. Softly rounded (not a pill) with a
        // hairline ring so a white flag still has an edge.
        render: (p) => (
          <div className="flex flex-col gap-0.5">
            {p.traders.length > 0 && (
              <span
                title={p.traders.map((tr) => tr.name).join(", ")}
                className="max-w-[10rem] truncate text-[11px] font-medium text-[var(--text-muted)]"
              >
                {p.traders.map((tr) => tr.name).join(", ")}
              </span>
            )}
            <ChipRow
              items={p.markets.map((m) => ({
                key: m.code,
                title: m.name,
                node: (
                  <span title={m.name} className="inline-flex">
                    {m.flagSvg ? (
                      // 20px static flag SVG; next/image buys nothing at this size.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={m.flagSvg}
                        alt={m.name}
                        width={20}
                        height={15}
                        className="h-[15px] w-5 rounded-[3px] object-cover ring-1 ring-black/10 dark:ring-white/15"
                      />
                    ) : (
                      <span className="text-xs font-semibold">{m.code}</span>
                    )}
                  </span>
                ),
              }))}
            />
          </div>
        ),
      },
      {
        key: "stock",
        label: t("col.stock"),
        align: "end",
        // Drop-shipping units (already summed by the offer rollup) when the
        // product has drop-shipping SKUs; otherwise the SUM of its Services SKUs.
        render: (p) => {
          const total = p.skuCount > 0 ? p.availableUnits : (p.servicesUnits ?? 0);
          return total > 0 ? <Num>{total}</Num> : <Pill tone="danger">0</Pill>;
        },
      },
      {
        key: "price",
        label: t("col.price"),
        align: "end",
        secondary: true,
        // Drop-shipping price, else the Services selling price the server fell
        // back to. "(-)" is a Services product with no price set yet; "—" is a
        // product with nothing to price at all. One line, always.
        // Drop-shipping price when the product has drop-shipping SKUs; else the
        // FIRST Services SKU's price, then the server's selling-price fallback
        // (`fromPrice`). "(-)" = Services product with no price yet.
        render: (p) => {
          // null / 0 / blank all read as "(-)"; anything real prints normally.
          const priced = (v?: string | null): v is string => !!v && Number(v) > 0;
          const text =
            p.skuCount > 0
              ? priced(p.fromPrice)
                ? `${p.fromPrice} ${currencyLabel(p.currencyCode ?? "", p.currencySymbol)}`
                : null
              : priced(p.servicesPrice)
                ? `${p.servicesPrice} ${symbolLabel(p.servicesCurrencySymbol ?? "")}`
                : priced(p.fromPrice)
                  ? `${p.fromPrice} ${currencyLabel(p.currencyCode ?? "", p.currencySymbol)}`
                  : null;
          return text ? (
            <Num>
              <span className="whitespace-nowrap">{text}</span>
            </Num>
          ) : (
            <span className="whitespace-nowrap text-[var(--text-body)]">(-)</span>
          );
        },
      },
      {
        key: "listed",
        sortable: true,
        label: t("col.status"),
        // Two DB columns collapse to three labels: not yet admin-approved →
        // "Pending"; approved and listed → "Live"; approved but unlisted →
        // "Hidden".
        render: (p) =>
          p.status !== "accepted_admin" ? (
            <Pill tone="warning">{t("status.pending")}</Pill>
          ) : p.availability ? (
            <Pill tone="success">{t("status.live")}</Pill>
          ) : (
            <Pill tone="neutral">{t("status.hidden")}</Pill>
          ),
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.created"),
        secondary: true,
        // Date, then who created it: `#id username` for a users.viewPii holder,
        // `#id` otherwise (the server decides — the label arrives pre-gated).
        // Clipped and titled so a long username never widens the column.
        render: (p) => (
          <TwoLine
            primary={<DateCell iso={p.createdAt} />}
            secondary={
              p.createdByLabel ? (
                // Link only for someone who can open profiles (users.view —
                // the same grant the /users/[id] page itself requires).
                canViewProfiles && p.createdById ? (
                  <Link
                    href={`/users/${p.createdById}`}
                    title={p.createdByLabel}
                    className="hover:text-[var(--color-primary)] hover:underline"
                  >
                    {clipText(p.createdByLabel, CREATOR_MAX)}
                  </Link>
                ) : (
                  <span title={p.createdByLabel}>
                    {clipText(p.createdByLabel, CREATOR_MAX)}
                  </span>
                )
              ) : undefined
            }
          />
        ),
      },
    ],
    [t, canViewProfiles],
  );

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
      kind: "select",
      searchable: true,
      options: categories.map((c) => ({ value: String(c.id), label: c.label })),
    };
    const stock: FilterDef = { key: "inStock", label: t("col.stock"), kind: "bool" };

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
        return [search, merchant, country, category, stock];
      }
      return [search, country, category, stock];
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
    ];
  }, [t, merchants, loadMerchants, traders, countries, categories, isMerchant, me?.roleKey]);

  // ── Header actions ───────────────────────────────────────────────────────
  // Merchant: "Add product" only (into the same form staff use, gated on
  // `products.request`). The Marketplace link lives in the sidebar now
  // ("Products ▸ Drop Marketplace").
  const headerActions: HeaderAction[] = isMerchant
    ? [
        {
          key: "add",
          label: t("act.addProduct"),
          // Merchant-only clone of the add flow (Dropshipping picker / Services).
          href: "/products/add",
          permission: "products.request",
        },
      ]
    : [
        { key: "add", label: t("act.addProduct"), href: "/products/create", permission: "products.manage" },
        // Bulk price / stock from a sheet. Either grant opens the page; the
        // wizard's API enforces the one the chosen action needs.
        ...((me?.permissions ?? []).includes("products.bulk") &&
        (me?.permissions ?? []).some((p) => p === "products.pricing" || p === "products.stock")
          ? [{ key: "bulk", label: t("act.bulkActions"), href: "/products/bulk-actions", variant: "outline" as const }]
          : []),
        // Editing a product is now THREE pages behind three grants (see
        // ProductNav). The row action lands on the first of them, so it is
        // gated on that page's grant and the nav hides whichever of the other
        // two this user does not hold.
        // The public catalog is its own Next app on the products subdomain, so
        // this leaves the dashboard rather than routing within it.
        { key: "market", label: t("act.marketplace"), href: PRODUCTS_URL, variant: "outline" as const },
      ];

  // ── Row actions ──────────────────────────────────────────────────────────
  // Merchant: exactly three, ALL inline (no "Options" overflow), no View / no
  // Delete / no Status. Edit + Pricing route into the review flow
  // (`products.request`); Stock opens the stock page, which is read-only for
  // him (no `products.stock`) — he can see his units, not move them.
  const rowActions: Array<RowAction<AdminProductRow>> = isMerchant
    ? [
        {
          // His product, approved: public page when live, his own unlisted link
          // (bound to his merchant id) when hidden.
          key: "view",
          label: t("act.view"),
          icon: <EyeIcon />,
          tone: "success" as const,
          disabled: (p: AdminProductRow) => p.status !== "accepted_admin",
          title: (p: AdminProductRow) =>
            p.status === "accepted_admin" ? undefined : t("act.viewUnderReview"),
          onSelect: (p: AdminProductRow) => void openStorefront(p),
        },
        {
          key: "pricing",
          label: "Pricing",
          icon: <TagIcon />,
          tone: "success" as const,
          menu: true,
          permission: "products.request",
          // Marketplace rows are read-only: the action is not offered at all.
          hidden: (p: AdminProductRow) => p.source === "marketplace",
          onSelect: pricing.show,
        },
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary" as const,
          menu: true,
          permission: "products.request",
          // Marketplace rows are read-only: the action is not offered at all.
          hidden: (p: AdminProductRow) => p.source === "marketplace",
          onSelect: (p: AdminProductRow) => router.push(`/products/${p.id}/edit`),
        },
        {
          key: "stock",
          label: t("act.stockManager"),
          icon: <BoxIcon />,
          tone: "warning" as const,
          // Merchant row reads View · Options · Stock — Options in the centre.
          afterMenu: true,
          permission: "products.request",
          // Marketplace rows are read-only: the action is not offered at all.
          hidden: (p: AdminProductRow) => p.source === "marketplace",
          onSelect: (p: AdminProductRow) => router.push(`/products/${p.id}/stock`),
        },
        {
          // Marketplace row: removes it from My Products only. Services row:
          // deletes his own product.
          key: "delete",
          label: t("act.delete"),
          icon: <TrashIcon />,
          tone: "danger" as const,
          // In the shared "Options" overflow, like Edit and Pricing.
          menu: true,
          permission: "products.request",
          onSelect: myDelete.show,
        },
      ]
    : [
        {
          // Open the product's public storefront page. No permission gate —
          // anyone who can see the list can look at what's live. It is live
          // only at `accepted_admin` AND `availability` (shown on the
          // marketplace) — dropshipping-vs-services no longer gates
          // reachability; any other state renders the button disabled with an
          // "under review" tooltip rather than 404-ing a new tab.
          key: "view",
          label: t("act.view"),
          icon: <EyeIcon />,
          tone: "success" as const,
          // Approved but hidden is viewable too, through the unlisted link.
          disabled: (p: AdminProductRow) => p.status !== "accepted_admin",
          title: (p: AdminProductRow) =>
            p.status === "accepted_admin" ? undefined : t("act.viewUnderReview"),
          onSelect: (p: AdminProductRow) => void openStorefront(p),
        },
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary" as const,
          // Into the shared "Options" overflow, same as /users. View and Delete
          // stay inline — the two things a row is looked at and retired with;
          // Edit and Pricing sit one click deeper.
          menu: true,
          // A route, not a dialog — the form is six steps and has to survive a
          // reload. See ProductForm for the rule.
          onSelect: (p: AdminProductRow) => router.push(`/products/${p.id}/edit`),
          permission: "products.manage",
        },
        {
          key: "stock",
          label: t("act.stockManager"),
          icon: <BoxIcon />,
          tone: "warning" as const,
          menu: true,
          // Same grant the Stock tab of the product itself sits behind (ProductNav).
          permission: "products.stock",
          onSelect: (p: AdminProductRow) => router.push(`/products/${p.id}/stock`),
        },
        {
          key: "status",
          label: t("col.status"),
          icon: <FlagIcon />,
          tone: "success" as const,
          menu: true,
          // The Status tab is reachable by anyone who may view the product.
          permission: "products.view",
          onSelect: (p: AdminProductRow) => router.push(`/products/${p.id}/status`),
        },
        {
          key: "pricing",
          label: "Pricing",
          icon: <TagIcon />,
          tone: "info" as const,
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
          tone: "danger" as const,
          // Archiving a product cascades to its offers and SKUs in one batch —
          // the dialog shows that count before confirming. Its own grant since
          // the split: retiring a product and editing one are different calls.
          onSelect: remove.show,
          permission: "products.delete",
        },
      ];

  return (
    <>
    <DataTable<AdminProductRow>
      title={t("page.products")}
      exportKind="products"
      // Merchant-submitted products in the last 48h. A merchant looking at this
      // same page gets nothing: the counter is scoped by `products.manage`.
      signalSection="product"
      // Merchant My Products: no Status / Created, and Source + Markets + Category
      // merged into one Market column (staff keep the separate columns).
      columns={
        isMerchant
          ? columns
              .filter((c) => !["listed", "createdAt", "category", "markets"].includes(c.key))
              .flatMap((c) =>
                c.key === "title"
                  ? [c, MERCHANT_MARKET_COLUMN]
                  : c.key === "price"
                    ? [c, MERCHANT_STATUS_COLUMN]
                    : [c],
              )
          : columns
      }
      filters={filters}
      rowKey={(p) => p.id}
      load={fetchProducts}
      refreshKey={refreshKey}
      bulkActions={isMerchant ? [] : bulkActions}
      headerActions={headerActions}
      rowActions={rowActions}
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
      <ConfirmDialog
        open={myDelete.open}
        onClose={myDelete.close}
        t={t}
        title={myDelete.row?.source === "marketplace" ? "Remove from My Products?" : "Delete this product?"}
        body={
          myDelete.row?.source === "marketplace"
            ? "It only leaves your list. The marketplace product itself is not changed."
            : "Your product is deleted. Our team can restore it from the archive if needed."
        }
        confirmLabel={myDelete.row?.source === "marketplace" ? "Remove" : t("act.delete")}
        onConfirm={async () => {
          if (!myDelete.row) return;
          // An agency acts on a merchant's list: a service product belongs to its
          // creator; a marketplace pick belongs to the merchant being filtered on.
          let forMerchant: string | undefined;
          if (me?.roleKey === "agency") {
            forMerchant =
              myDelete.row.source === "marketplace"
                ? (urlParams.get("merchantId") ?? undefined)
                : (myDelete.row.createdById ?? undefined);
            if (!forMerchant) {
              notify.error("Filter by the merchant first, then remove.");
              return;
            }
          }
          await deleteMyProduct(Number(myDelete.row.id), forMerchant);
          notify.success("Done");
          refresh();
        }}
      />
      <ProductBulkDialog
        kind={bulk?.kind ?? null}
        ids={bulk?.ids ?? []}
        onClose={() => setBulk(null)}
        onDone={refresh}
      />
    </>
  );
}
