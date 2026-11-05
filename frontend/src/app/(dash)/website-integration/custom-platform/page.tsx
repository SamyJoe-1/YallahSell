"use client";

import * as React from "react";
import { Package, Pencil, Trash2, Webhook } from "lucide-react";
import { DataTable } from "@/components/table/DataTable";
import { DateCell, Pill } from "@/components/table/cells";
import type { Column, FilterDef, TablePage } from "@/components/table/types";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { deleteCustomPlatform, fetchCustomPlatforms, type CustomPlatform } from "@/lib/api/customPlatform";

const BASE = "/website-integration/custom-platform";
const LANG: Record<string, string> = { en: "English", ar: "Arabic", ru: "Russian" };

const flag = (q: URLSearchParams, k: string): boolean | undefined => {
  const v = q.get(k);
  return v === "1" ? true : v === "0" ? false : undefined;
};

/**
 * The store list is a few dozen admin rows at most (cold path), so it is fetched
 * once and filtered / paged here — the table still gets the same TablePage shape
 * as every server-paged list.
 */
async function loadStores(q: URLSearchParams): Promise<TablePage<CustomPlatform>> {
  const all = await fetchCustomPlatforms();
  const search = (q.get("search") ?? "").trim().toLowerCase();
  const products = flag(q, "products");
  const webhook = flag(q, "webhook");
  const rows = all.filter(
    (p) =>
      (!search ||
        p.name.toLowerCase().includes(search) ||
        p.baseUrl.toLowerCase().includes(search) ||
        (p.marketerName ?? "").toLowerCase().includes(search)) &&
      (products === undefined || p.productsEnabled === products) &&
      (webhook === undefined || p.webhookEnabled === webhook),
  );
  const perPage = Number(q.get("perPage") ?? 25) || 25;
  const totalPages = Math.max(1, Math.ceil(rows.length / perPage));
  const page = Math.min(Math.max(Number(q.get("page") ?? 1) || 1, 1), totalPages);
  const start = (page - 1) * perPage;
  const slice = rows.slice(start, start + perPage);
  return {
    rows: slice,
    pageInfo: {
      page,
      perPage,
      total: rows.length,
      totalPages,
      from: slice.length ? start + 1 : 0,
      to: start + slice.length,
      clamped: false,
    },
  };
}

export default function CustomPlatformListPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const del = useRowDialog<CustomPlatform>();
  const [refreshKey, setRefreshKey] = React.useState(0);

  const columns: Array<Column<CustomPlatform>> = React.useMemo(
    () => [
      {
        key: "store",
        label: "Store",
        primary: true,
        render: (r) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{r.name}</span>
            <span className="truncate text-xs text-[var(--text-body)]" dir="ltr">
              {r.baseUrl}
            </span>
          </span>
        ),
      },
      {
        key: "merchant",
        label: t("col.merchant"),
        render: (r) =>
          r.marketerName ? (
            <span className="text-xs">{r.marketerName}</span>
          ) : (
            <Pill tone="warning">Not linked</Pill>
          ),
      },
      {
        key: "products",
        label: "Products push",
        secondary: true,
        render: (r) => (r.productsEnabled ? <Pill tone="success">ON · daily 06:00</Pill> : <Pill tone="neutral">OFF</Pill>),
      },
      {
        key: "webhook",
        label: "Order webhook",
        secondary: true,
        render: (r) => (r.webhookEnabled ? <Pill tone="success">ON</Pill> : <Pill tone="neutral">OFF</Pill>),
      },
      {
        key: "locale",
        label: "Language",
        secondary: true,
        render: (r) => <span className="text-xs">{LANG[r.locale] ?? r.locale}</span>,
      },
      {
        key: "created",
        label: t("col.created"),
        secondary: true,
        render: (r) => <DateCell iso={r.createdAt} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "Search store, URL or merchant…" },
      {
        key: "products",
        label: "Products push",
        kind: "select",
        options: [
          { value: "1", label: "ON" },
          { value: "0", label: "OFF" },
        ],
      },
      {
        key: "webhook",
        label: "Order webhook",
        kind: "select",
        options: [
          { value: "1", label: "ON" },
          { value: "0", label: "OFF" },
        ],
      },
    ],
    [t],
  );

  return (
    <>
      <DataTable<CustomPlatform>
        title="Custom Platform"
        columns={columns}
        filters={filters}
        rowKey={(r) => String(r.id)}
        load={loadStores}
        showDate={false}
        refreshKey={refreshKey}
        headerActions={[
          { key: "create", label: "Add store", href: `${BASE}/create`, variant: "primary", permission: "custom-platform.access" },
        ]}
        rowActions={[
          {
            key: "products",
            label: "Products",
            icon: <Package className="h-4 w-4" />,
            tone: "primary",
            onSelect: (r) => router.push(`${BASE}/${r.id}/products`),
          },
          {
            key: "orders",
            label: "Order webhook",
            icon: <Webhook className="h-4 w-4" />,
            tone: "info",
            onSelect: (r) => router.push(`${BASE}/${r.id}/orders`),
          },
          {
            key: "edit",
            label: t("act.edit"),
            icon: <Pencil className="h-4 w-4" />,
            tone: "secondary",
            onSelect: (r) => router.push(`${BASE}/${r.id}/edit`),
          },
          {
            key: "delete",
            label: t("act.delete"),
            icon: <Trash2 className="h-4 w-4" />,
            tone: "danger",
            onSelect: del.show,
          },
        ]}
      />
      <ConfirmDialog
        open={del.open}
        onClose={del.close}
        tone="danger"
        title="Delete store"
        body={del.row ? `"${del.row.name}" — its daily push and order webhook stop.` : ""}
        confirmLabel={t("act.delete")}
        t={t}
        onConfirm={async () => {
          if (!del.row) return;
          try {
            await deleteCustomPlatform(del.row.id);
            notify.success("Store deleted");
            setRefreshKey((k) => k + 1);
          } catch (e) {
            notify.error(friendlyMessage(e).message);
          }
        }}
      />
    </>
  );
}
