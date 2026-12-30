"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Pill } from "@/components/table/cells";
import type { Column, FilterDef, FilterOption } from "@/components/table/types";
import {
  fetchActivityLog,
  fetchActivityActors,
  type ActivityLogRow,
} from "@/lib/api/admin";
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
 *
 * The stored `section`/`action` are machine tokens (`order`, `sku.stock_changed`).
 * Nothing built on those tokens is shown raw: `sectionLabel` / `actionLabel`
 * turn them into words for the column and the filter, with the token kept in
 * the `title` for anyone who needs the exact value.
 */

/** Entity types the log carries — mirrors the emit sites server-side. */
const SECTIONS = [
  "order",
  "product",
  "sku",
  "user",
  "role",
  "permission",
  "country",
  "city",
  "area",
  "category",
  "collection",
  "banner",
  "lane",
  "integration",
  "media",
  "landing_page",
  "wallet",
  "cache",
  "auth",
] as const;

/** Machine section token → the word a reader sees. */
const SECTION_LABELS: Record<string, string> = {
  order: "Order",
  product: "Product",
  sku: "SKU",
  user: "User",
  role: "Role",
  permission: "Permission",
  country: "Country",
  category: "Category",
  collection: "Collection",
  banner: "Banner",
  lane: "Lane",
  integration: "Integration",
  media: "Media",
  landing_page: "Landing page",
  wallet: "Wallet",
  cache: "Cache",
  auth: "Sign-in",
};

function sectionLabel(section: string): string {
  return (
    SECTION_LABELS[section] ??
    section.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())
  );
}

/**
 * Verbs that are NOT the generic lifecycle set — each its own audited act.
 * Kept in sync with `ActivityAction` in the backend's `activity.types.ts`.
 */
const SPECIAL_ACTIONS = [
  "product.status_changed",
  "product.availability_changed",
  "product.pricing_changed",
  "product.cross_sell_changed",
  "sku.stock_changed",
  "integration.verified",
  "integration.enabled",
  "integration.disabled",
  "integration.secret_rotated",
  "order.created",
  "order.imported",
  "order.status_changed",
  "order.reset",
  "order.paid",
  "order.resettled",
  "order.refunded",
  "order.contacted",
  "order.items_changed",
  "order.assigned",
  "order.hidden",
  "order.dispatch_changed",
  "order.awb_changed",
  "order.client_updated",
  "order.final_total_changed",
  "order.final_total_requested",
  "order.final_total_rejected",
  "wallet.txn_status_changed",
  "wallet.txn_deleted",
  "landing_page.created",
  "landing_page.updated",
  "landing_page.approved",
  "landing_page.rejected",
  "landing_page.reopened",
  "landing_page.draft_submitted",
  "landing_page.draft_approved",
  "landing_page.draft_rejected",
  "user.roles_changed",
  "user.disabled",
  "user.enabled",
  "user.access_link_minted",
  "user.access_link_used",
  "role.permissions_changed",
  "country.rate_changed",
  "cache.flushed",
  "auth.login",
  "auth.login_failed",
] as const;

/** The five verbs every section shares. */
const GENERIC_VERBS = [
  "created",
  "updated",
  "archived",
  "restored",
  "purged",
] as const;

/** Plain-words label for a generic verb (no section context needed). */
const GENERIC_VERB_LABELS: Record<string, string> = {
  created: "Created",
  updated: "Updated",
  archived: "Archived",
  restored: "Restored",
  purged: "Deleted permanently",
};

/**
 * Full dotted action → the phrase a non-technical reader understands.
 * Only the specials need an entry; generic `section.verb` codes fall through
 * to `GENERIC_VERB_LABELS` and then to a de-snaked title-case of the verb.
 */
const ACTION_LABELS: Record<string, string> = {
  "product.status_changed": "Status changed",
  "product.availability_changed": "Visibility changed",
  "product.pricing_changed": "Pricing changed",
  "product.cross_sell_changed": "Cross-sell changed",
  "sku.stock_changed": "Stock changed",
  "integration.verified": "Verified",
  "integration.enabled": "Enabled",
  "integration.disabled": "Disabled",
  "integration.secret_rotated": "Secret rotated",
  "order.created": "Created",
  "order.imported": "Imported from sheet",
  "order.status_changed": "Status changed",
  "order.reset": "Reset",
  "order.paid": "Set as paid",
  "order.resettled": "Re-settled",
  "order.refunded": "Refunded",
  "order.contacted": "Contacted",
  "order.items_changed": "Items changed",
  "order.assigned": "Operator assigned",
  "order.dispatch_changed": "Dispatch stage changed",
  "order.awb_changed": "AWB changed",
  "order.client_updated": "Client details updated",
  "order.final_total_changed": "Final total changed",
  "order.final_total_requested": "Final price change requested",
  "order.final_total_rejected": "Final price request rejected",
  "wallet.txn_status_changed": "Transaction status changed",
  "wallet.txn_deleted": "Transaction deleted",
  "landing_page.created": "Created",
  "landing_page.updated": "Updated",
  "landing_page.approved": "Approved",
  "landing_page.rejected": "Rejected",
  "landing_page.reopened": "Reopened",
  "landing_page.draft_submitted": "Edit submitted for review",
  "landing_page.draft_approved": "Edit approved",
  "landing_page.draft_rejected": "Edit rejected",
  "user.roles_changed": "Roles changed",
  "user.disabled": "Account disabled",
  "user.enabled": "Account enabled",
  "user.access_link_minted": "Access link created",
  "user.access_link_used": "Access link used",
  "role.permissions_changed": "Permissions changed",
  "country.rate_changed": "Exchange rate changed",
  "cache.flushed": "Cache flushed",
  "auth.login": "Signed in",
  "auth.login_failed": "Sign-in failed",
};

/** `order.items_changed` → "Items changed". The verb, in words. */
function actionLabel(action: string): string {
  const known = ACTION_LABELS[action];
  if (known) return known;
  const verb = action.slice(action.indexOf(".") + 1);
  return (
    GENERIC_VERB_LABELS[verb] ??
    verb.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())
  );
}

/** For the Action filter, where there is no Section column beside it. */
function actionOptionLabel(action: string): string {
  const section = action.slice(0, action.indexOf("."));
  return `${sectionLabel(section)} — ${actionLabel(action)}`;
}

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

  // "User" filter typeahead — value→label cache so the applied-filter chip can
  // name the picked account after the panel closes (same pattern as the Orders
  // queue filters).
  const actorLabels = React.useRef<Map<string, string>>(new Map());

  const loadActors = React.useCallback(async (q: string): Promise<FilterOption[]> => {
    const rows = await fetchActivityActors(q);
    return rows.map((u) => {
      actorLabels.current.set(u.id, u.label);
      return { value: u.id, label: u.label };
    });
  }, []);

  const resolveActor = React.useCallback(
    (v: string) => actorLabels.current.get(v),
    [],
  );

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
            {sectionLabel(r.section)}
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
            {actionLabel(r.action)}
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
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(() => {
    const sectionOptions: FilterOption[] = SECTIONS.map((s) => ({
      value: s,
      label: sectionLabel(s),
    }));

    const generic = SECTIONS.flatMap((s) =>
      GENERIC_VERBS.map((v) => `${s}.${v}`),
    );
    const actionOptions: FilterOption[] = [...SPECIAL_ACTIONS, ...generic]
      .filter((a, i, arr) => arr.indexOf(a) === i)
      .map((a) => ({ value: a, label: actionOptionLabel(a) }))
      .sort((a, b) => a.label.localeCompare(b.label));

    return [
      {
        key: "search",
        label: t("table.filters"),
        kind: "search",
        placeholder: "label, summary, target…",
      },
      {
        key: "actor",
        label: "User",
        kind: "asyncselect",
        loadOptions: loadActors,
        resolveLabel: resolveActor,
        placeholder: "Search users…",
      },
      { key: "section", label: "Section", kind: "select", options: sectionOptions },
      {
        key: "action",
        label: "Action",
        kind: "select",
        searchable: true,
        options: actionOptions,
      },
    ];
  }, [t, loadActors, resolveActor]);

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
