"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Pill } from "@/components/table/cells";
import type { Column, FilterDef, FilterOption } from "@/components/table/types";
import { fetchActivityLog, type ActivityLogRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";

/**
 * Activity Logs — the dashboard-wide audit trail (`activity_log`).
 *
 * ONE table for every section: Orders, Products, SKUs, Users, Roles, Countries,
 * Integrations and everything added later all write here, told apart by
 * `section` (entity type) and `action` (the dotted verb). This screen is the
 * read side — who did what, where, and when — with the same table + filter-bar
 * template as every other list page.
 *
 * It is read-only by design: nothing in the product edits or deletes an
 * activity row, so there is no row action and no "manage" grant — just
 * `activity.view`.
 */

/** Entity types the log actually carries — mirrors the emit sites server-side. */
const SECTIONS = [
  "order",
  "product",
  "sku",
  "user",
  "role",
  "permission",
  "country",
  "category",
  "collection",
  "banner",
  "lane",
  "integration",
  "media",
  "cache",
  "auth",
] as const;

/** Verbs that are NOT the generic lifecycle four — each its own audited act. */
const SPECIAL_ACTIONS = [
  "product.status_changed",
  "sku.stock_changed",
  "integration.verified",
  "integration.enabled",
  "integration.disabled",
  "integration.secret_rotated",
  "order.created",
  "order.imported",
  "order.status_changed",
  "order.reset",
  "order.contacted",
  "order.items_changed",
  "order.assigned",
  "order.dispatch_changed",
  "order.client_updated",
  "order.final_total_changed",
  "user.roles_changed",
  "role.permissions_changed",
  "country.rate_changed",
  "cache.flushed",
  "auth.login",
  "auth.login_failed",
] as const;

const SECTION_TONE: Record<string, "neutral" | "info" | "success" | "warning" | "danger"> = {
  order: "info",
  product: "success",
  sku: "success",
  user: "warning",
  role: "warning",
  permission: "warning",
  auth: "danger",
  cache: "danger",
};

function actionTone(action: string): "neutral" | "info" | "success" | "warning" | "danger" {
  if (action.endsWith(".purged") || action === "auth.login_failed") return "danger";
  if (action.endsWith(".archived") || action.endsWith(".disabled")) return "warning";
  if (action.endsWith(".created") || action.endsWith(".restored") || action.endsWith(".verified"))
    return "success";
  return "neutral";
}

function fmtWhen(iso: string): string {
  // Same compact "YYYY-MM-DD HH:mm:ss" the Archive/App-logs screens use — a log
  // reader wants seconds, not a relative "2 hours ago".
  return iso.slice(0, 19).replace("T", " ");
}

export default function ActivityLogsPage() {
  const { t } = useI18n();

  const columns: Array<Column<ActivityLogRow>> = React.useMemo(
    () => [
      {
        key: "occurredAt",
        label: "When",
        sortable: true,
        render: (r) => (
          <span className="whitespace-nowrap font-mono text-xs tabular-nums">
            {fmtWhen(r.occurredAt)}
          </span>
        ),
      },
      {
        key: "actor",
        label: "User",
        sortable: true,
        render: (r) => {
          // "System" ONLY when there is genuinely no actor (cron, consumer,
          // migration). A real id with no name still reads as that person.
          const name = r.actorLabel ?? (r.actorId ? `User #${r.actorId}` : "System");
          return (
            <span className="flex flex-col">
              <span
                className={
                  r.actorId ? "font-medium" : "font-medium text-[var(--text-muted)]"
                }
              >
                {name}
              </span>
              {r.actorId && r.actorLabel && (
                <span className="text-[11px] text-[var(--text-muted)]">#{r.actorId}</span>
              )}
            </span>
          );
        },
      },
      {
        key: "section",
        label: "Section",
        sortable: true,
        render: (r) => (
          <Pill tone={SECTION_TONE[r.section] ?? "neutral"} title={r.section}>
            {r.section}
          </Pill>
        ),
      },
      {
        key: "action",
        label: "Action",
        sortable: true,
        primary: true,
        render: (r) => (
          <Pill tone={actionTone(r.action)} title={r.action}>
            {r.action}
          </Pill>
        ),
      },
      {
        key: "target",
        label: "Target",
        render: (r) => (
          <span className="flex flex-col">
            <span className="text-sm">
              {r.entityLabel ?? (r.entityId ? `#${r.entityId}` : "—")}
            </span>
            {r.entityLabel && r.entityId && (
              <span className="text-[11px] text-[var(--text-muted)]">#{r.entityId}</span>
            )}
          </span>
        ),
      },
      {
        key: "summary",
        label: "Details",
        render: (r) => (
          <span className="flex flex-col gap-1">
            {r.summary ? (
              <span className="text-sm text-[var(--text-body)]">{r.summary}</span>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">—</span>
            )}
            {r.diff && (
              <code className="max-w-[28rem] truncate rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] text-[var(--text-body)]">
                {r.diff}
              </code>
            )}
          </span>
        ),
      },
      {
        key: "ip",
        label: "IP",
        secondary: true,
        render: (r) => (
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {r.ip ?? "—"}
          </span>
        ),
      },
      {
        key: "requestId",
        label: "Request",
        secondary: true,
        render: (r) => (
          <span
            className="font-mono text-[11px] text-[var(--text-muted)]"
            title={r.requestId ?? undefined}
          >
            {r.requestId ? r.requestId.slice(0, 8) : "—"}
          </span>
        ),
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(() => {
    const sectionOptions: FilterOption[] = SECTIONS.map((s) => ({ value: s, label: s }));

    const generic = SECTIONS.flatMap((s) =>
      ["created", "updated", "archived", "restored", "purged"].map((v) => `${s}.${v}`),
    );
    const actionOptions: FilterOption[] = [...SPECIAL_ACTIONS, ...generic]
      .filter((a, i, arr) => arr.indexOf(a) === i)
      .sort()
      .map((a) => ({ value: a, label: a }));

    return [
      {
        key: "search",
        label: t("table.filters"),
        kind: "search",
        placeholder: "label, summary, IP…",
      },
      { key: "actor", label: "User", kind: "search", placeholder: "name or #id…" },
      { key: "section", label: "Section", kind: "select", options: sectionOptions },
      {
        key: "action",
        label: "Action",
        kind: "select",
        searchable: true,
        options: actionOptions,
      },
    ];
  }, [t]);

  return (
    <DataTable<ActivityLogRow>
      title={t("nav.activityLogs")}
      columns={columns}
      filters={filters}
      rowKey={(r) => r.id}
      load={fetchActivityLog}
      emptyHint="No activity recorded for this filter."
    />
  );
}
