"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Num, Pill } from "@/components/table/cells";
import type {
  BulkAction,
  Column,
  FilterDef,
  HeaderAction,
  RowAction,
} from "@/components/table/types";
import {
  fetchNotificationsPage,
  type NotificationRow,
} from "@/lib/api/admin";
import {
  clearAllNotifications,
  dismissManyNotifications,
  dismissNotification,
  markAllNotificationsRead,
  markManyNotificationsRead,
  markNotificationRead,
} from "@/lib/api/notifications";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";

/**
 * `/notifications` — the bell's feed with room to breathe.
 *
 * It is the SAME data the offcanvas shows and the SAME per-row verbs (mark
 * read, clear, mark all) — just on the shared list template every other section
 * uses, so it gets real pagination, a date window, a search box and column
 * sorting for free. Reached only from the panel's "See all" link; deliberately
 * NOT in the sidebar (lib/nav.ts) — it is a detail view of the bell, not a
 * section of its own.
 *
 * No permission gate, for the same reason the feed has none: the query is
 * scoped to the viewer inside the resolver, so "your own notifications" is all
 * anyone can ever load.
 */

/** Section prefixes — must match the server's `@IsIn` list on NotificationPageArgs. */
const SECTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "order", label: "Orders" },
  { value: "product", label: "Products" },
  { value: "sku", label: "Stock" },
  { value: "user", label: "Users" },
  { value: "banner", label: "Banners" },
  { value: "collection", label: "Collections" },
  { value: "security", label: "Security" },
  { value: "system", label: "System" },
];

const SECTION_TONE: Record<
  string,
  "neutral" | "info" | "success" | "warning" | "danger"
> = {
  order: "info",
  product: "success",
  sku: "warning",
  user: "warning",
  security: "danger",
  system: "neutral",
};

/** Compact "YYYY-MM-DD HH:mm" — a feed reader wants the clock, full stamp on hover. */
function fmtWhen(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}

/**
 * `product.created` means nothing to a normal user. Map every known type to a
 * plain phrase; anything shipped later without an entry falls back to a
 * de-dotted, sentence-cased version ("sku.stock_out" → "Sku stock out") rather
 * than showing the raw key.
 */
const TYPE_LABEL: Record<string, string> = {
  "product.created": "New product",
  "sku.stock_low": "Stock running low",
  "sku.stock_critical": "Stock critically low",
  "sku.stock_out": "Out of stock",
  "user.registered": "New sign-up",
  "user.created": "User added",
  "banner.created": "New banner",
  "collection.created": "New collection",
  "order.created": "New order",
  "order.imported": "Orders imported",
  "order.confirmed": "Order confirmed",
  "order.delivered": "Order delivered",
  "security.new_device": "New device sign-in",
  "system.announcement": "Announcement",
};

function prettyType(type: string): string {
  const known = TYPE_LABEL[type];
  if (known) return known;
  const words = type.replace(/[._]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export default function NotificationsPage() {
  const { t } = useI18n();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  /** Run a mutation, toast its outcome, refetch the page on success. */
  const run = React.useCallback(
    async (op: () => Promise<void>, ok: string): Promise<void> => {
      try {
        await op();
        notify.success(ok);
        refresh();
      } catch (e) {
        const { message, reference } = friendlyMessage(e);
        notify.error(message, { reference: reference ?? undefined });
      }
    },
    [refresh],
  );

  const columns: Array<Column<NotificationRow>> = React.useMemo(
    () => [
      {
        key: "createdAt",
        label: "When",
        sortable: true,
        render: (r) => (
          <span
            className="whitespace-nowrap font-mono text-xs tabular-nums"
            title={new Date(r.createdAt).toLocaleString()}
          >
            {fmtWhen(r.createdAt)}
          </span>
        ),
      },
      {
        key: "read",
        label: "Status",
        render: (r) =>
          r.read ? (
            <Pill tone="neutral">read</Pill>
          ) : (
            <Pill tone="danger">unread</Pill>
          ),
      },
      {
        key: "type",
        label: "Type",
        sortable: true,
        render: (r) => (
          <Pill
            tone={SECTION_TONE[r.type.split(".")[0]] ?? "neutral"}
            title={r.type}
          >
            {prettyType(r.type)}
          </Pill>
        ),
      },
      {
        key: "title",
        label: "Notification",
        primary: true,
        render: (r) => (
          <span className="flex flex-col gap-0.5">
            <span
              className={
                r.read
                  ? "text-sm font-semibold text-[var(--text-muted)]"
                  : "text-sm font-bold text-[var(--text-heading)]"
              }
            >
              {r.title}
            </span>
            {r.body && (
              <span className="max-w-[34rem] truncate text-xs text-[var(--text-muted)]">
                {r.body}
              </span>
            )}
          </span>
        ),
      },
      {
        key: "itemCount",
        label: "Count",
        align: "end",
        hideOnCard: true,
        render: (r) =>
          r.itemCount > 1 ? <Num>{r.itemCount}</Num> : <span className="text-xs text-[var(--text-muted)]">—</span>,
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "search",
        label: t("table.filters"),
        kind: "search",
        placeholder: "title, message…",
      },
      {
        key: "section",
        label: "Section",
        kind: "select",
        options: SECTIONS.map((s) => ({ value: s.value, label: s.label })),
      },
      {
        key: "read",
        label: "Status",
        kind: "select",
        options: [
          { value: "all", label: "All" },
          { value: "unread", label: "Unread" },
          { value: "read", label: "Read" },
        ],
      },
    ],
    [t],
  );

  const rowActions: Array<RowAction<NotificationRow>> = React.useMemo(
    () => [
      {
        key: "read",
        label: t("shell.markRead"),
        icon: <CheckIcon />,
        tone: "primary",
        hidden: (r) => r.read,
        onSelect: (r) =>
          void run(
            () => markNotificationRead(r.id),
            t("shell.markRead"),
          ),
      },
      {
        key: "clear",
        label: t("shell.clear"),
        icon: <TrashIcon />,
        tone: "danger",
        onSelect: (r) =>
          void run(() => dismissNotification(r.id), t("shell.clear")),
      },
    ],
    [t, run],
  );

  const bulkActions: Array<BulkAction<NotificationRow>> = React.useMemo(
    () => [
      {
        key: "read",
        label: t("shell.markRead"),
        onSelect: (rows) =>
          void run(
            () => markManyNotificationsRead(rows.map((r) => r.id)),
            t("shell.markRead"),
          ),
      },
      {
        key: "clear",
        label: t("shell.clear"),
        tone: "danger",
        onSelect: (rows) =>
          void run(
            () => dismissManyNotifications(rows.map((r) => r.id)),
            t("shell.clear"),
          ),
      },
    ],
    [t, run],
  );

  const headerActions: HeaderAction[] = React.useMemo(
    () => [
      {
        key: "readAll",
        label: t("shell.readAll"),
        variant: "outline",
        onSelect: () =>
          void run(markAllNotificationsRead, t("shell.readAll")),
      },
      {
        key: "clearAll",
        label: t("notif.clearAll"),
        variant: "danger",
        onSelect: () => void run(clearAllNotifications, t("notif.clearAll")),
      },
    ],
    [t, run],
  );

  return (
    <DataTable<NotificationRow>
      title={t("shell.notifications")}
      columns={columns}
      filters={filters}
      rowKey={(r) => r.id}
      load={fetchNotificationsPage}
      refreshKey={refreshKey}
      rowActions={rowActions}
      bulkActions={bulkActions}
      headerActions={headerActions}
      emptyHint={t("shell.noNotifications")}
    />
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
    </svg>
  );
}
