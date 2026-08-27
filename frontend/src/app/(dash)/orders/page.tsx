"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import {
  Pill,
  Num,
  TwoLine,
  DateCell,
  EyeIcon,
} from "@/components/table/cells";
import type {
  Column,
  FilterDef,
  RowAction,
  BulkAction,
} from "@/components/table/types";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  fetchOrders,
  fetchOrderAgents,
  formatMoney,
  STATUS_TONE,
  TYPE_LABEL,
  type OrderRow,
  type OrderStatus,
  type OrderType,
} from "@/lib/api/orders";
import { OrderStatusStrip } from "./OrderStatusStrip";
import { AssignOrderDialog } from "./AssignOrderDialog";

/**
 * Orders — one page, six sidebar views (`?view=`), the SAME `<DataTable>` as
 * every other section.
 *
 *   (none)      All Orders  — everything the caller may see
 *   mine        My Orders   — orders assigned to me (agent_id = my id)
 *   pending     status = pending
 *   processing  status ∈ {processing, no_answer}
 *   shipping    status ∈ {wfd, dip}
 *   returned    status = returned
 *
 * The view is injected into the loader exactly the way `/users` injects
 * `?group=` → `roleKeys`. A call-centre agent without `orders.viewAll` is
 * scoped server-side to their own rows, so every view already reads as
 * "…of mine" for them.
 *
 * The per-status count strip (All / My only) is a sibling above the table, not
 * a change to `<DataTable>` — it just sets the `status` filter in the URL.
 */

type ViewKey = "all" | "mine" | "pending" | "processing" | "shipping" | "returned";

const VIEW_STATUSES: Partial<Record<ViewKey, OrderStatus[]>> = {
  pending: ["pending"],
  processing: ["processing", "no_answer"],
  shipping: ["wfd", "dip"],
  returned: ["returned"],
};

const VIEW_TITLE: Record<ViewKey, MessageKey> = {
  all: "nav.ordersAll",
  mine: "nav.ordersMine",
  pending: "nav.ordersPending",
  processing: "nav.ordersProcessing",
  shipping: "nav.ordersShipping",
  returned: "nav.ordersReturned",
};

const TYPES: OrderType[] = [
  "drop_shipping",
  "call_center",
  "logistic",
  "full_operation",
];

const STATUS_OPTIONS: Array<{ value: OrderStatus; labelKey: MessageKey }> = [
  { value: "pending", labelKey: "status.pending" },
  { value: "processing", labelKey: "status.processing" },
  { value: "no_answer", labelKey: "status.no_answer" },
  { value: "confirmed", labelKey: "status.confirmed" },
  { value: "wfd", labelKey: "status.wfd" },
  { value: "dip", labelKey: "status.dip" },
  { value: "delivered", labelKey: "status.delivered" },
  { value: "returned", labelKey: "status.returned" },
  { value: "cancelled", labelKey: "status.cancelled" },
  { value: "duplicated", labelKey: "status.duplicated" },
];

/** Streak at which the order auto-cancels. Mirrors NO_ANSWER_STREAK_LIMIT. */
const STREAK_LIMIT = 9;

function AssignIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M22 11h-6" />
    </svg>
  );
}

export default function OrdersPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const user = useDashboardUser();
  const params = useSearchParams();

  const canAssign = (user?.permissions ?? []).includes("orders.viewAll");
  const view = (params.get("view") as ViewKey) || "all";
  const showStats = view === "all" || view === "mine";
  const meId = user?.id ?? null;

  const [assignFor, setAssignFor] = React.useState<string[] | null>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  // Agent id → name for the Agent column (viewAll only). Declared before the
  // column memo that reads it.
  const [agentNames, setAgentNames] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (!canAssign) return;
    let cancelled = false;
    fetchOrderAgents()
      .then((list) => {
        if (!cancelled)
          setAgentNames(Object.fromEntries(list.map((a) => [a.id, a.label])));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [canAssign]);

  // ── The loader — same shape every list uses; the view is folded in here ──
  const load = React.useCallback(
    (q: URLSearchParams) => {
      const groupStatuses = VIEW_STATUSES[view];
      if (groupStatuses) {
        // The view IS the status filter — it wins over anything in the URL.
        q.delete("status");
        q.delete("statuses");
        for (const s of groupStatuses) q.append("statuses", s);
      }
      if (view === "mine" && meId) q.set("agentId", meId);
      return fetchOrders(q);
    },
    [view, meId],
  );

  // ── Columns ──────────────────────────────────────────────────────────────
  const columns: Array<Column<OrderRow>> = React.useMemo(() => {
    const cols: Array<Column<OrderRow>> = [
      {
        key: "reference",
        primary: true,
        sortable: true,
        label: t("col.order"),
        render: (o) => <span className="font-semibold">{o.reference}</span>,
      },
      {
        key: "client",
        label: t("col.client"),
        render: (o) => (
          <TwoLine
            primary={o.clientName}
            secondary={<span dir="ltr">{o.clientPhone}</span>}
          />
        ),
      },
      {
        key: "type",
        label: t("col.type"),
        secondary: true,
        render: (o) => (
          <span className="text-xs text-[var(--text-body)]">
            {TYPE_LABEL[o.type]}
          </span>
        ),
      },
      {
        key: "status",
        sortable: true,
        label: t("col.status"),
        render: (o) => (
          <Pill tone={STATUS_TONE[o.status]}>{t(o.statusLabelKey)}</Pill>
        ),
      },
    ];

    if (canAssign) {
      cols.push({
        key: "agent",
        label: t("orders.col.agent"),
        secondary: true,
        render: (o) =>
          o.agentId ? (
            <span className="text-xs">{agentNames[o.agentId] ?? `#${o.agentId}`}</span>
          ) : (
            <Pill tone="neutral">{t("orders.unassigned")}</Pill>
          ),
      });
    }

    cols.push(
      {
        key: "calls",
        sortable: true,
        label: t("col.calls"),
        align: "end",
        render: (o) => (
          <span className="tabular-nums">
            {o.callAttempts}
            {o.noAnswerStreak > 0 && (
              <span
                className={
                  o.noAnswerStreak >= STREAK_LIMIT - 2
                    ? "ms-1 text-warning"
                    : "ms-1 text-[var(--text-body)]"
                }
                title={t("orders.noAnswerStreak")}
              >
                ({o.noAnswerStreak}/{STREAK_LIMIT})
              </span>
            )}
          </span>
        ),
      },
      {
        key: "grandTotal",
        sortable: true,
        label: t("col.total"),
        align: "end",
        render: (o) => <Num>{formatMoney(o.grandTotal, o.currencyCode)}</Num>,
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.created"),
        secondary: true,
        render: (o) => <DateCell iso={o.createdAt} />,
      },
    );
    return cols;
  }, [t, canAssign, agentNames]);

  // ── Filters ──────────────────────────────────────────────────────────────
  const filters: FilterDef[] = React.useMemo(() => {
    const fs: FilterDef[] = [
      {
        key: "search",
        label: t("table.filters"),
        kind: "search",
        placeholder: "reference, client, phone…",
      },
      {
        key: "type",
        label: t("col.type"),
        kind: "select",
        options: TYPES.map((ty) => ({ value: ty, label: TYPE_LABEL[ty] })),
      },
    ];
    // On a coarse status view the status IS the view — a status filter on top
    // would only ever narrow it and reads as redundant. All / My keep it.
    if (showStats) {
      fs.splice(1, 0, {
        key: "status",
        label: t("col.status"),
        kind: "select",
        options: STATUS_OPTIONS.map((s) => ({
          value: s.value,
          label: t(s.labelKey),
        })),
      });
    }
    return fs;
  }, [t, showStats]);

  // ── Row / bulk actions ───────────────────────────────────────────────────
  const rowActions: Array<RowAction<OrderRow>> = [
    {
      key: "view",
      label: t("act.view"),
      icon: <EyeIcon />,
      tone: "success",
      onSelect: (o) => router.push(`/orders/${o.id}`),
      permission: "orders.view",
    },
    {
      key: "assign",
      label: t("orders.assign"),
      icon: <AssignIcon />,
      tone: "primary",
      onSelect: (o) => setAssignFor([o.id]),
      permission: "orders.viewAll",
    },
  ];

  const bulkActions: Array<BulkAction<OrderRow>> = [
    {
      key: "assign",
      label: t("orders.assign"),
      icon: <AssignIcon />,
      onSelect: (rows) => setAssignFor(rows.map((r) => r.id)),
      permission: "orders.viewAll",
    },
  ];

  return (
    <div className="space-y-4">
      {showStats && (
        <OrderStatusStrip
          agentId={view === "mine" ? meId : null}
          refreshKey={refreshKey}
        />
      )}

      <DataTable<OrderRow>
        title={t(VIEW_TITLE[view])}
        columns={columns}
        filters={filters}
        rowKey={(o) => o.id}
        load={load}
        refreshKey={refreshKey}
        showDate
        rowActions={rowActions}
        bulkActions={bulkActions}
      />

      <AssignOrderDialog
        key={assignFor?.join(",") ?? "none"}
        open={assignFor !== null}
        orderIds={assignFor ?? []}
        onClose={() => setAssignFor(null)}
        onDone={refresh}
      />
    </div>
  );
}
