"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import { useIsMobile } from "@/components/table/useIsMobile";
import {
  Pill,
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
import { fetchAgencyOptions } from "@/lib/api/agency";
import { fetchTraders } from "@/lib/api/admin";
import {
  fetchOrders,
  reverseExclude,
  FINISHED_OPTION,
  NOT_FINISHED_OPTION,
  statusVars,
  fetchOrderAgents,
  agentVars,
  UNASSIGNED_AGENT,
  fetchOrderMarketers,
  fetchCancelReasons,
  searchOrderProducts,
  searchOrderSkus,
  assignOrders,
  bulkHideOrders,
  formatMoney,
  STATUS_KEY,
  TYPE_LABEL,
  orderTypeFilterOptions,
  typeVars,
  type OrderRow,
  type OrderStatus,
  type OrderTone,
  type OrderType,
} from "@/lib/api/orders";
import { fetchDialCodes, fetchCities, placeLabel, type DialCode } from "@/lib/api/geo";
import { cn } from "@/lib/cn";
import { useOrdersScope } from "@/lib/orders-scope";
import { notify } from "@/lib/notify";
import { ErrorState } from "@/components/feedback/ErrorState";
import type { TableState } from "@/components/table/types";
import { OrderStatusStrip, cardGroupStatuses } from "./OrderStatusStrip";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { ShipFailMark } from "@/components/orders/ShipFailMark";
import { AssignOrderDialog } from "./AssignOrderDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { BulkStatusDialog } from "./BulkStatusDialog";
import {
  BulkOrdersActionDialog,
  type BulkOrdersAction,
} from "./BulkOrdersActionDialog";
import { OrderQuickView } from "./OrderQuickView";
import { FinalPriceDecisionDialog } from "@/components/orders/FinalPriceRequest";
import { BadgeCheck, PenLine } from "lucide-react";
import { OrderStatusFlowDialog } from "./OrderStatusFlowDialog";
import { OrderCallsHistoryById } from "./OrderCallsHistoryDialog";
import { OrderProductManagerDialog } from "./OrderProductManagerDialog";
import { OrderTotalsDialog } from "./OrderTotalsDialog";
import { AddCallDialog } from "@/components/orders/CallsCard";
import { OrderDeleteDialog } from "./OrderDeleteDialog";
import type { ExportColumnOption } from "@/components/table/ExportDialog";

/**
 * Orders — one page, seven sidebar views (`?view=`), the SAME `<DataTable>` as
 * every other section.
 *
 *   (none)      All Orders  — everything the caller may see
 *   mine        My Orders   — orders assigned to me (agent_id = my id)
 *   unassigned  Unassigned  — orders with no operator (agent_id IS NULL)
 *   pending     status = pending
 *   delayed     status = delayed
 *   shipping    status ∈ {wfd, dip}
 *   delivered   status = delivered
 *   returned    status = returned
 *
 * The view is injected into the loader exactly the way `/users` injects
 * `?group=` → `roleKeys`. A call-center agent without `orders.viewAll` is
 * scoped server-side to their own rows, so every view already reads as
 * "…of mine" for them.
 *
 * The per-status count strip (All / My only) is a sibling above the table, not
 * a change to `<DataTable>` — it just sets the `status` filter in the URL.
 */

type ViewKey =
  | "all"
  | "mine"
  | "unassigned"
  | "pending"
  | "delayed"
  | "shipping"
  | "delivered"
  | "returned"
  | "failed";

/** Failed Shipping keeps only what is needed to read the reason and fix it. */
const FAILED_COLUMNS = ["id", "client", "product", "merchant", "reason"];
const FAILED_FILTERS = ["search", "type", "merchantIds", "agencyId", "countryId", "productIds", "skuIds"];

/**
 * Orders lands on the last 90 days, not all-time. The value is shared by the
 * table (its date baseline) and the status strip (which must count the SAME
 * window) — an untouched URL carries no `date` param, so the strip cannot read
 * this back and has to be told.
 */
const ORDERS_DATE_PRESET = "last_90" as const;

/**
 * Sheet columns offered by the export dialog's "Customize Columns". Keys mirror
 * `OrdersResolver.EXPORT_COLUMNS`; the server intersects, so a stale key is
 * harmless. Labels are the sheet's own headers.
 */
const ORDER_EXPORT_COLUMNS: ExportColumnOption[] = [
  ["product", "Product Description"],
  ["sku", "SKU"],
  ["id", "Reference"],
  ["reference", "Ext. Reference"],
  ["awb", "AWB"],
  ["clientName", "Name"],
  ["mobile", "Mobile"],
  ["clientCity", "City"],
  ["area", "Area"],
  ["clientAddress", "Address"],
  ["country", "Country"],
  ["paymentType", "Payment Type"],
  ["payableTotal", "COD Amount"],
  ["pieces", "Pieces"],
  ["unitPrice", "Price"],
  ["weight", "Weight"],
  ["status", "status"],
  ["createdAt", "created_at"],
  ["updatedAt", "updated_at"],
  ["type", "Type"], ["lineKind", "Line type"], ["trader", "Trader"], ["productId", "Product ID"], ["primaryTotal", "Primary total"], ["liftTotal", "Lift total"],
  ["deliveryFee", "Delivery fee"], ["rtoFee", "RTO fee"],
  ["currencyCode", "Currency"], ["merchant", "Merchant"], ["agent", "Operator"],
  ["assignedAt", "Assigned"], ["callAttempts", "Calls"],
  ["cancelReason", "Cancel reason"], ["confirmedAt", "Confirmed"],
  ["deliveredAt", "Delivered"], ["cancelledAt", "Cancelled"],
].map(([key, label]) => ({ key, label }));

const VIEW_STATUSES: Partial<Record<ViewKey, OrderStatus[]>> = {
  pending: ["pending"],
  delayed: ["delayed"],
  shipping: ["wfd", "dip"],
  delivered: ["delivered"],
  returned: ["returned"],
};

const VIEW_TITLE: Record<ViewKey, MessageKey> = {
  all: "nav.ordersAll",
  mine: "nav.ordersMine",
  unassigned: "nav.ordersUnassigned",
  pending: "nav.ordersPending",
  delayed: "nav.ordersDelayed",
  shipping: "nav.ordersShipping",
  delivered: "nav.ordersDelivered",
  returned: "nav.ordersReturned",
  failed: "nav.ordersFailedShipping",
};

const STATUS_OPTIONS: Array<{ value: OrderStatus; labelKey: MessageKey }> = [
  { value: "pending", labelKey: "status.pending" },
  { value: "processing", labelKey: "status.processing" },
  { value: "no_answer", labelKey: "status.no_answer" },
  { value: "delayed", labelKey: "status.delayed" },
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

/**
 * Calls widget tone — driven ONLY by how many calls have been logged on the
 * order, nothing else. 0 is a problem (danger), 1–3 is early (warning), 4–8 is
 * normal work (neutral), 9+ is a thoroughly-worked order (success).
 */
function callsTone(attempts: number): OrderTone {
  if (attempts <= 0) return "danger";
  if (attempts <= 3) return "warning";
  if (attempts <= 8) return "neutral";
  return "success";
}

/**
 * The order TYPE rides UNDER the status badge: a small solid dot + a muted
 * label, never a second tinted pill (a same-hue pill under the status reads as
 * a duplicate of it). Hues track TYPE_TONE 1:1.
 */
const TYPE_DOT: Record<OrderType, string> = {
  drop_shipping: "bg-primary-500",
  call_center: "bg-warning",
  logistic: "bg-success",
  full_operation: "bg-[var(--text-muted)]",
};

/** Finished-for-its-type marker; the hover title is the finish moment. */
function FinishedMark({ at }: { at: string | null }) {
  if (!at) return null;
  const when = new Date(at).toLocaleString();
  return (
    <span
      title={when}
      aria-label={when}
      className="inline-flex shrink-0 cursor-default text-primary-500"
    >
      <BadgeCheck className="h-4 w-4 fill-primary-500/15" strokeWidth={2.2} aria-hidden />
    </span>
  );
}

function PlusIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
    </svg>
  );
}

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

function TruckIcon() {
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
      <path d="M1 3h15v13H1z" />
      <path d="M16 8h4l3 3v5h-7z" />
      <circle cx="5.5" cy="18.5" r="2.5" />
      <circle cx="18.5" cy="18.5" r="2.5" />
    </svg>
  );
}

function EditIcon() {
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
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function TrashIcon() {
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
      <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6" />
    </svg>
  );
}

function PhoneIcon() {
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
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L16 12l5 2v4a1 1 0 0 1-1.1 1A16 16 0 0 1 4 5.1 1 1 0 0 1 5 4z" />
    </svg>
  );
}

function BoxIcon() {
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
      <path d="M21 8 12 3 3 8l9 5 9-5Z" />
      <path d="M3 8v8l9 5 9-5V8M12 13v8" />
    </svg>
  );
}

function HideIcon() {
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
      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 5c7 0 10.5 7 10.5 7a13.16 13.16 0 0 1-2.16 3.19M6.6 6.6C3.3 8.5 1.5 12 1.5 12s3.5 7 10.5 7a10.9 10.9 0 0 0 5.4-1.4M2 2l20 20" />
    </svg>
  );
}

function StatusSwapIcon() {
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
      <path d="M4 8h13l-3-3M20 16H7l3 3" />
    </svg>
  );
}

export default function OrdersPage() {
  const { t, locale } = useI18n();
  const router = useAppRouter();
  const user = useDashboardUser();
  const params = useSearchParams();
  // Mounted at /orders or /orders/cold — same page, the route picks the set.
  const { cold, merchants, base } = useOrdersScope();

  const canAssign = (user?.permissions ?? []).includes("orders.viewAll");
  // An agency picks among ITS merchants (orderMarketers is scoped server-side).
  const canFilterMerchant =
    canAssign || (user?.permissions ?? []).includes("orders.viewAgency");
  // STAFF only: "Agency" = that agency's merchants + itself (server resolves the set).
  const [agencyOptions, setAgencyOptions] = React.useState<Array<{ value: string; label: string }>>([]);
  React.useEffect(() => {
    if (!canAssign) return;
    fetchAgencyOptions()
      .then((r) => setAgencyOptions(r.map((a) => ({ value: a.id, label: a.label }))))
      .catch(() => setAgencyOptions([]));
  }, [canAssign]);
  // Staff only, like the Trader export column; the server checks the same key.
  const canSeeTraders = (user?.permissions ?? []).includes("traders.view");
  const [traderOptions, setTraderOptions] = React.useState<Array<{ value: string; label: string }>>([]);
  React.useEffect(() => {
    if (!canSeeTraders) return;
    fetchTraders(new URLSearchParams({ perPage: "200", sort: "name", dir: "asc" }))
      .then((p) => setTraderOptions(p.rows.map((r) => ({ value: String(r.id), label: r.name }))))
      .catch(() => setTraderOptions([]));
  }, [canSeeTraders]);
  const view = (params.get("view") as ViewKey) || "all";
  const failedView = view === "failed";
  const showStats = view === "all" || view === "mine";
  const meId = user?.id ?? null;
  // The active status-card group, on All / My only. Drives the loader below.
  const cardKey = showStats ? params.get("cards") : null;
  // `?reverse=1`: the chosen filters exclude. Undefined on every normal visit.
  const exclude = React.useMemo(
    () =>
      reverseExclude(new URLSearchParams(params.toString()), {
        status: (VIEW_STATUSES[view] ?? cardGroupStatuses(cardKey)).length > 0,
        agent: view === "mine" || view === "unassigned",
      }),
    [params, view, cardKey],
  );

  const [assignFor, setAssignFor] = React.useState<string[] | null>(null);
  const [bulkStatusFor, setBulkStatusFor] = React.useState<string[] | null>(null);
  const [bulkActionFor, setBulkActionFor] = React.useState<{
    action: BulkOrdersAction;
    ids: string[];
  } | null>(null);
  const [hideFor, setHideFor] = React.useState<string[] | null>(null);
  const [viewFor, setViewFor] = React.useState<string | null>(null);
  // `?search=<id>&open=1` (navbar quick-search for a merchant) opens that
  // order's quick-look popup once on arrival. Only a numeric id qualifies.
  // Not one-shot per mount: this page can stay mounted between visits, so each
  // arrival with `open=1` must open again. The flag is stripped once consumed
  // (replaceState — Next syncs it into useSearchParams) so it cannot re-fire.
  const openParam = params.get("open");
  const searchParam = params.get("search");
  React.useEffect(() => {
    if (openParam !== "1") return;
    if (!searchParam || !/^\d+$/.test(searchParam)) return;
    setViewFor(searchParam);
    const u = new URL(window.location.href);
    u.searchParams.delete("open");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  }, [openParam, searchParam]);
  const [callsFor, setCallsFor] = React.useState<string | null>(null);
  const [flowFor, setFlowFor] = React.useState<string | null>(null);
  // Pen icon on a row with a pending final-price request → decision pop-up.
  const [reviewFor, setReviewFor] = React.useState<{
    requestId: string;
    currency: string;
  } | null>(null);
  const [historyFor, setHistoryFor] = React.useState<string | null>(null);
  const [productMgrFor, setProductMgrFor] = React.useState<string | null>(null);
  const [deleteFor, setDeleteFor] = React.useState<string[] | null>(null);
  // The row's total opens the Totals pop-up for anyone who may change one.
  const [totalsFor, setTotalsFor] = React.useState<string | null>(null);
  const canEditTotals = ["orders.primaryTotal.edit", "orders.finalTotal.edit", "orders.finalTotal.request"].some(
    (p) => user?.permissions.includes(p),
  );
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  // Countries — one `fetchDialCodes` (module-cached, reference tier) feeds both
  // the flag before the client phone AND the Country filter's options.
  const [countries, setCountries] = React.useState<DialCode[]>([]);
  const flags = React.useMemo(
    () =>
      Object.fromEntries(
        countries.map((d) => [
          d.countryId,
          { code: d.code, flagSvg: d.flagSvg },
        ]),
      ) as Record<number, { code: string; flagSvg: string | null }>,
    [countries],
  );
  React.useEffect(() => {
    let cancelled = false;
    fetchDialCodes()
      .then((list) => !cancelled && setCountries(list))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Cancellation reasons — reference tier, loaded once for the filter's picklist.
  const [cancelReasons, setCancelReasons] = React.useState<
    Array<{ id: number; content: string }>
  >([]);
  React.useEffect(() => {
    let cancelled = false;
    fetchCancelReasons()
      .then((list) => !cancelled && setCancelReasons(list))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // value → label for async-filter chips (Marketer / Product / SKU). Populated
  // by the loaders below as the user searches, read back by `resolveLabel` so
  // the DataTable chip row shows names, not raw ids.
  const asyncLabels = React.useRef<Map<string, string>>(new Map());

  // Agent id → name for the Agent column, and the same list as options for
  // the Agent filter (both viewAll-only). Declared before the column/filter
  // memos that read them.
  const [agentNames, setAgentNames] = React.useState<Record<string, string>>({});
  const [agentOptions, setAgentOptions] = React.useState<
    Array<{ value: string; label: string }>
  >([]);
  React.useEffect(() => {
    if (!canAssign) return;
    let cancelled = false;
    fetchOrderAgents()
      .then((list) => {
        if (cancelled) return;
        setAgentNames(Object.fromEntries(list.map((a) => [a.id, a.label])));
        setAgentOptions(list.map((a) => ({ value: a.id, label: a.label })));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [canAssign]);

  // ── The loader — same shape every list uses; the view is folded in here ──
  const load = React.useCallback(
    (q: URLSearchParams) => {
      // Sidebar view first: a coarse view (Pending / Processing / …) IS the
      // status filter. Otherwise, on All / My, a clicked status card is.
      const groupStatuses = VIEW_STATUSES[view] ?? cardGroupStatuses(cardKey);
      if (groupStatuses.length) {
        // A clicked card + "Finished" / "Not Finished": both must hold.
        const { finished } = statusVars(q.getAll("statuses"));
        if (!VIEW_STATUSES[view] && finished !== undefined) {
          q.set("finishedOnly", finished ? "1" : "0");
        }
        q.delete("status");
        q.delete("statuses");
        for (const s of groupStatuses) q.append("statuses", s);
      }
      if (view === "mine" && meId) q.set("agentId", meId);
      if (view === "unassigned") q.set("unassigned", "1");
      if (cold) q.set("cold", "1");
      if (merchants) q.set("skipHidden", "1");
      if (view === "failed") q.set("failedShipping", "1");
      return fetchOrders(q, exclude);
    },
    [view, cardKey, meId, cold, merchants, exclude],
  );

  // Export args — the SAME projection `load` sends, minus the page/date bits
  // <ExportDialog> owns. The sidebar view is folded in here exactly as above so
  // the sheet is scoped to what the screen shows, never the whole queue.
  const exportArgs = React.useCallback(
    (state: TableState): Record<string, unknown> => {
      const v = state.values;
      const arr = (x: string | string[] | undefined): string[] =>
        Array.isArray(x) ? x : x ? [x] : [];
      const num = (x: string | string[] | undefined): number | undefined =>
        typeof x === "string" && x !== "" ? Number(x) : undefined;

      const groupStatuses = VIEW_STATUSES[view] ?? cardGroupStatuses(cardKey);
      const args: Record<string, unknown> = {
        perPage: state.perPage,
        sort: state.sort,
        dir: state.dir,
        search: (v.search as string) || undefined,
        ...typeVars(v.type as string),
        countryId: num(v.countryId),
        cityId: (v.cityId as string) || undefined,
        merchantIds: arr(v.merchantIds).length ? arr(v.merchantIds) : undefined,
        agencyId: (v.agencyId as string) || undefined,
        ...agentVars(v.agentId as string),
        cancelReasonId: num(v.cancelReasonId),
        productIds: arr(v.productIds).length ? arr(v.productIds).map(Number) : undefined,
        skuIds: arr(v.skuIds).length ? arr(v.skuIds) : undefined,
        traderId: num(v.traderId),
        callCount: (v.callCount as string) || undefined,
        payment: (v.payment as string) || undefined,
        dateField:
          v.dateField && v.dateField !== "created"
            ? (v.dateField as string)
            : undefined,
      };
      // View wins over an on-screen status filter, same precedence as `load`.
      if (groupStatuses.length) {
        args.statuses = groupStatuses;
        if (!VIEW_STATUSES[view]) {
          args.finishedOnly = statusVars(arr(v.statuses)).finished;
        }
      } else if (arr(v.statuses).length) {
        Object.assign(args, statusVars(arr(v.statuses)));
      }
      if (view === "mine" && meId) {
        args.agentId = meId;
        delete args.unassigned;
      }
      if (view === "unassigned") args.unassigned = true;
      if (cold) args.cold = true;
      if (merchants) args.skipHidden = true;
      if (exclude) args.exclude = exclude;
      return args;
    },
    [view, cardKey, meId, cold, merchants, exclude],
  );

  const copyReference = React.useCallback(
    async (ref: string): Promise<void> => {
      try {
        await navigator.clipboard.writeText(ref);
        notify.success(t("orders.refCopied", { ref }));
      } catch {
        notify.info(ref);
      }
    },
    [t],
  );

  const isMobile = useIsMobile();

  // ── Columns ──────────────────────────────────────────────────────────────
  const columns: Array<Column<OrderRow>> = React.useMemo(() => {
    const cols: Array<Column<OrderRow>> = [
      // The id is ours and is the only identifier for every order.
      {
        key: "id",
        primary: true,
        sortable: true,
        label: t("col.id"),
        // `<span>`, not `<div>`: the mobile card renders the primary column
        // inside a `<p>`, and a block-level child there is a hydration error.
        render: (o) => (
          // Mobile card: one line, reference BEFORE the ID in reading order.
          // `flex-row-reverse` is direction-aware, so it mirrors by itself:
          // LTR → [ref][ID], RTL → ref on the right, ID on its left.
          // No `dir` override — that is what pinned RTL to the LTR order.
          // Desktop table keeps the stacked pair.
          <span
            className={
              isMobile
                ? "inline-flex flex-row-reverse items-center gap-2"
                : "flex flex-col items-start gap-0.5"
            }
          >
            <span className="font-semibold">
              {`${o.idPrefix ?? ""}${o.id}${o.idSuffix ?? ""}`}
              {o.finalRequestId && (
                // A final-price change is waiting for review on this order.
                <sup
                  title={t("orders.finalRequest.pendingTip")}
                  className="ms-1 inline-flex align-super"
                >
                  <span
                    className="h-2 w-2 animate-pulse rounded-full bg-danger"
                    aria-hidden="true"
                  />
                </sup>
              )}
            </span>
            {o.reference && (
              // Chip — copies ONLY the reference; capped at 8 chars, full value
              // on the tooltip. stopPropagation so it never activates the row.
              <button
                type="button"
                title={o.reference}
                onClick={(e) => {
                  e.stopPropagation();
                  void copyReference(o.reference as string);
                }}
                className="inline-flex max-w-full items-center whitespace-nowrap rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-body)] tabular-nums transition hover:text-[var(--text)] hover:ring-1 hover:ring-[var(--border)]"
              >
                {o.reference.length > 8
                  ? `${o.reference.slice(0, 8)}…`
                  : o.reference}
              </button>
            )}
          </span>
        ),
      },
      // Client — name over the FULL dialable number: `+<code> <national>`, with
      // the country flag kept right before it. The code was implicit before
      // (only the flag hinted it); an operator copying a number off this row
      // now gets one they can actually dial.
      {
        key: "client",
        label: t("col.client"),
        render: (o) => {
          const flag = flags[o.countryId];
          // The name is clipped to the width of the flag + phone line under
          // it, not a fixed char count: the name line is `w-0 min-w-full`, so
          // it contributes nothing to the column's intrinsic width (the phone
          // line alone sets it) and then stretches to exactly that width and
          // ellipsises. Full name stays on the `title` tooltip.
          return (
            <span className="grid">
              <span
                title={o.clientName}
                className="w-0 min-w-full truncate font-medium"
              >
                {o.clientName}
              </span>
              <span className="whitespace-nowrap text-xs text-[var(--text-body)]">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  {flag?.flagSvg && (
                    // eslint-disable-next-line @next/next/no-img-element -- a
                    // 14px static flag; next/image is all overhead here.
                    <img
                      src={flag.flagSvg}
                      alt=""
                      width={14}
                      height={10}
                      className="shrink-0 rounded-[2px]"
                    />
                  )}
                  <span dir="ltr" className="tabular-nums">
                    {o.clientPhoneCode ? `+${o.clientPhoneCode} ` : ""}
                    {o.clientPhone}
                  </span>
                </span>
              </span>
            </span>
          );
        },
      },
      // Product — first (primary) line's title, truncated, over a coloured
      // widget of the price the customer actually pays. A zero payable total is
      // almost always a data problem (missing prices / a broken import), so it
      // flips the widget to danger rather than reading as a legitimate "free".
      {
        key: "product",
        label: t("col.product"),
        render: (o) => {
          const title =
            (locale === "ar" ? o.firstProductAr : o.firstProductEn) ??
            o.firstProductEn ??
            o.firstProductAr;
          // Hard 18-char cap with an ellipsis — the full title stays on the
          // `title` tooltip. A char cap, not just CSS `truncate`, because the
          // column has no fixed width and a long unbroken title otherwise
          // widens it and forces the table to scroll sideways.
          const PRODUCT_MAX = 18;
          const shortTitle =
            title && title.length > PRODUCT_MAX
              ? `${title.slice(0, PRODUCT_MAX).trimEnd()}…`
              : title;
          const zeroTotal = Number(o.payableTotal) === 0;
          return (
            <TwoLine
              primary={
                <span title={title ?? undefined}>{shortTitle ?? "—"}</span>
              }
              secondary={
                // Final price (warning) + the money badge: estimated profit
                // (dashed, green text) → actual profit once delivered (success) → fees owed
                // (danger) on returned / Payment-off orders. The badge comes
                // from the per-order Redis key, not computed here.
                <span className="inline-flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    disabled={!canEditTotals}
                    className="cursor-pointer disabled:cursor-auto"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTotalsFor(o.id);
                    }}
                  >
                    <Pill
                      tone={
                        zeroTotal
                          ? "danger"
                          : cold
                            ? // Cold orders: the price pill carries the order's state.
                              o.status === "returned"
                              ? "danger"
                              : o.status === "delivered"
                                ? "success"
                                : o.finalRequestId
                                  ? "warning"
                                  : "info"
                            : "warning"
                      }
                      title={t("orders.finalPriceTip")}
                    >
                      {formatMoney(o.payableTotal, o.currencySymbol)}
                    </Pill>
                  </button>
                  {o.finalRequestId && (
                    // Pending final-price change — opens the approve / reject pop-up.
                    <button
                      type="button"
                      title={t("orders.finalRequest.pendingTip")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setReviewFor({
                          requestId: o.finalRequestId as string,
                          currency: o.currencySymbol,
                        });
                      }}
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-warning/15 text-warning transition hover:bg-warning/25"
                    >
                      <PenLine className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                  {!cold && o.profitKind && o.profitAmount !== null && (
                    <Pill
                      // Dashed = still moving: an estimate, or fees accruing on
                      // an order that has not finished. Border = text colour.
                      outline={
                        o.profitKind === "estimated" ||
                        (o.profitKind === "fees" &&
                          o.status !== "returned" &&
                          o.status !== "delivered" &&
                          o.status !== "cancelled")
                      }
                      tone={
                        o.profitKind === "fees"
                          ? "danger"
                          : // A loss is never green — estimated or delivered.
                            Number(o.profitAmount) < 0
                            ? "danger"
                            : "success"
                      }
                      title={t(
                        o.profitKind === "fees"
                          ? "orders.feesTip"
                          : o.profitKind === "actual"
                            ? "orders.actualProfitTip"
                            : "orders.estProfitTip",
                      )}
                    >
                      {/* No sign on any of them — the red tone carries a loss. */}
                      {o.profitKind === "estimated" && "≈ "}
                      {formatMoney(
                        o.profitAmount.replace(/^[-+]/, ""),
                        o.currencySymbol,
                      )}
                    </Pill>
                  )}
                </span>
              }
            />
          );
        },
      },
      // Status — its own colour + its own (animated) icon, and the ONE
      // canonical name, never the logistics relabel.
      {
        key: "status",
        sortable: true,
        label: t("col.status"),
        render: (o) => (
          // `items-start` for the desktop table (left-aligned column); flips to
          // `items-end` on the mobile card, where every value hugs the row's
          // end beside its label. 727px is the table→card cutover
          // (`useIsMobile`), so the two never disagree at a boundary width.
          <div className="flex flex-col items-start gap-0.5 max-[727px]:items-end">
            {/* ONE line: just the badge. Everything else is its hover title —
                "<status> - <latest carrier status>" while in DIP, then the
                order type and, for a logistic order in wfd, the dispatch stage. */}
            {/* Click opens the status history right here. The hover title
                below stays on the badge itself. */}
            <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFlowFor(o.id);
              }}
              className="inline-flex cursor-pointer items-center rounded-full transition hover:brightness-110 active:scale-95"
            >
            <OrderStatusBadge
              status={o.status}
              // A refunded order IS returned, but the status cell reads
              // "Refunded" instead (and the payment pill is dropped, below).
              label={o.payment === "refunded" ? t("orders.refunded") : t(STATUS_KEY[o.status])}
              title={[
                // Literally "DIP - <latest carrier status>" — not the translated
                // status name ("In Transit" for a logistic order).
                o.status === "dip" && o.qsSubstatus
                  ? `DIP - ${o.qsSubstatus}`
                  : o.payment === "refunded"
                    ? t("orders.refundedTip")
                    : t(STATUS_KEY[o.status]),
                TYPE_LABEL[o.type],
                o.dispatchStageLabelKey ? t(o.dispatchStageLabelKey) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            />
            </button>
            {/* Finished for its type — the hover title is the finish moment. */}
            {o.type !== "call_center" && <FinishedMark at={o.finishedAt} />}
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <span
                  className={cn("h-1.5 w-1.5 shrink-0 rounded-full", TYPE_DOT[o.type])}
                />
                {TYPE_LABEL[o.type]}
                {o.type === "call_center" && <FinishedMark at={o.finishedAt} />}
              </span>
              <ShipFailMark message={o.shipFailMessage} at={o.shipFailAt} source={o.shipFailSource} />
              {/* COD (080): on the SAME line, directly AFTER the order type —
                  Paid / Unpaid for a delivered Payment-ON order. Nothing for
                  any other order. */}
              {o.payment !== "refunded" &&
                o.status === "delivered" &&
                o.financeManaged && (
                  <Pill
                    tone={o.payment === "paid" ? "success" : "warning"}
                    title={o.payment === "paid" ? undefined : t("orders.unpaidTip")}
                  >
                    {o.payment === "paid" ? t("orders.paid") : t("orders.unpaid")}
                  </Pill>
                )}
            </span>
          </div>
        ),
      },
    ];

    if (canAssign) {
      // Agent — "-" when nobody owns it; otherwise the name over the assigned
      // date in a muted widget. Name is word-truncated: show first word + "…".
      cols.push({
        key: "agent",
        label: t("orders.col.agent"),
        secondary: true,
        render: (o) =>
          o.agentId ? (
            <div className="flex flex-col items-start gap-0.5">
              <span className="text-xs" title={agentNames[o.agentId] ?? `#${o.agentId}`}>
                {(() => {
                  const name = agentNames[o.agentId] ?? `#${o.agentId}`;
                  const spaceIdx = name.indexOf(" ");
                  return spaceIdx > 0 ? `${name.slice(0, spaceIdx)}…` : name;
                })()}
              </span>
              {o.assignedAt && (
                <Pill tone="neutral">
                  <time
                    dateTime={o.assignedAt}
                    title={new Date(o.assignedAt).toLocaleString()}
                    suppressHydrationWarning
                  >
                    {new Date(o.assignedAt).toLocaleDateString()}
                  </time>
                </Pill>
              )}
            </div>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">-</span>
          ),
      });

      // Merchant — replaces the Type column (type now rides under the status).
      // `merchantLabel` is `#<id>` for everyone and `#<id> <username>` only for
      // a `users.viewPii` holder — the server decides, this just splits the
      // string it was handed onto two lines. Username truncated to 10 chars.
      // Staff-only, same as Agent: a merchant's own orders are all theirs,
      // so the column is a no-op for them.
      cols.push({
        key: "merchant",
        label: t("col.merchant"),
        secondary: true,
        render: (o) => {
          const label = o.merchantLabel ?? `#${o.merchantId}`;
          const sp = label.indexOf(" ");
          const USERNAME_MAX = 10;
          return sp === -1 ? (
            <span className="text-xs tabular-nums">{label}</span>
          ) : (
            <TwoLine
              primary={
                <span className="text-xs tabular-nums">{label.slice(0, sp)}</span>
              }
              secondary={
                <span
                  className="text-xs"
                  title={label.slice(sp + 1)}
                >
                  {(() => {
                    const username = label.slice(sp + 1);
                    return username.length > USERNAME_MAX
                      ? `${username.slice(0, USERNAME_MAX).trimEnd()}…`
                      : username;
                  })()}
                </span>
              }
            />
          );
        },
      });
    }

    cols.push(
      // Calls — tone purely by call count: 0 danger, 1–3 warning, 4–8 normal,
      // 9+ success. Reads "N/9".
      {
        key: "calls",
        sortable: true,
        label: t("col.calls"),
        align: "end",
        render: (o) => (
          // Click opens the call history right here (no View → widget detour).
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHistoryFor(o.id);
            }}
            title={t("callsHistory.title")}
            className="inline-flex cursor-pointer rounded-full transition hover:brightness-110 active:scale-95"
          >
            <Pill tone={callsTone(o.callAttempts)}>
              <span className="tabular-nums">
                {o.callAttempts}/{STREAK_LIMIT}
              </span>
            </Pill>
          </button>
        ),
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.created"),
        secondary: true,
        // Modified date folded under Created (pen icon = "modified on"); the
        // standalone column is gone, SORT_MAP.updatedAt stays for deep links.
        render: (o) => (
          <div className="flex flex-col items-start gap-0.5">
            <DateCell iso={o.createdAt} />
            <span
              className="inline-flex items-center gap-1 text-[var(--text-muted)]"
              title={t("col.modified")}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 opacity-70"
              >
                <path
                  d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <time
                dateTime={o.updatedAt}
                title={new Date(o.updatedAt).toLocaleString()}
                suppressHydrationWarning
                className="whitespace-nowrap text-[10px] leading-tight"
              >
                {new Date(o.updatedAt).toLocaleDateString()}
              </time>
            </span>
          </div>
        ),
      },
    );
    if (!failedView) return cols;
    cols.push({
      key: "reason",
      label: t("orders.col.shipFailReason"),
      render: (o) => (
        <div className="flex max-w-md flex-col items-start gap-0.5 whitespace-normal">
          <span className="text-xs font-medium text-danger">{o.shipFailMessage ?? "—"}</span>
          <span className="text-[11px] text-[var(--text-muted)]" suppressHydrationWarning>
            {[
              TYPE_LABEL[o.type],
              o.shipFailAt ? new Date(o.shipFailAt).toLocaleString() : null,
              o.shipFailSource,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
      ),
    });
    return cols.filter((c) => FAILED_COLUMNS.includes(c.key));
  }, [t, locale, canAssign, agentNames, flags, copyReference, isMobile, cold, failedView, canEditTotals]);

  // ── Filters ──────────────────────────────────────────────────────────────
  // Async loaders. Each caches value→label into `asyncLabels` so the chip row
  // can name the picked ids after the panel closes.
  const remember = React.useCallback((key: string, label: string) => {
    asyncLabels.current.set(key, label);
  }, []);

  const loadMarketers = React.useCallback(
    async (q: string) => {
      const rows = await fetchOrderMarketers(q);
      return rows.map((m) => {
        remember(`m:${m.id}`, m.label);
        return { value: m.id, label: m.label };
      });
    },
    [remember],
  );

  const loadProducts = React.useCallback(
    async (q: string) => {
      const rows = await searchOrderProducts(q);
      return rows.map((p) => {
        const label =
          (locale === "ar" ? p.titleAr : p.titleEn) || p.titleEn || p.titleAr;
        remember(`p:${p.productId}`, label);
        return { value: String(p.productId), label };
      });
    },
    [locale, remember],
  );

  const loadSkus = React.useCallback(
    async (q: string) => {
      const rows = await searchOrderSkus(q);
      // The SKU code, nothing else — no product title, no variety.
      return rows.map((s) => {
        const label = s.code.trim();
        remember(`s:${s.skuId}`, label);
        return { value: s.skuId, label };
      });
    },
    [remember],
  );

  const loadCities = React.useCallback(
    async (
      q: string,
      ctx: { draft: Record<string, string | string[] | undefined> },
    ) => {
      const countryId = Number(ctx.draft.countryId);
      if (!countryId) return [];
      const cities = await fetchCities(countryId);
      const ql = q.toLowerCase();
      return cities
        .filter((c) => !ql || placeLabel(c).toLowerCase().includes(ql))
        .slice(0, 30)
        .map((c) => {
          remember(`c:${c.id}`, placeLabel(c));
          return { value: c.id, label: placeLabel(c) };
        });
    },
    [remember],
  );

  // A shared / reloaded link (`?merchantId=24`) arrives with the id only — the
  // name lives in `asyncLabels`, which is filled by the panel's typeahead, so
  // the chip read "Merchant: 24" until the user reopened the panel. Resolve it
  // once from the same endpoint (digits-only search matches by id). `labelTick`
  // rebuilds `filters` so the chip re-reads the map.
  const [labelTick, setLabelTick] = React.useState(0);
  // Joined to a string so the effect deps compare by value, not array identity.
  const merchantParam = params.getAll("merchantIds").join(",");
  React.useEffect(() => {
    if (!merchantParam || !canFilterMerchant) return;
    const missing = merchantParam
      .split(",")
      .filter((id) => id && !asyncLabels.current.has(`m:${id}`));
    if (!missing.length) return;
    let cancelled = false;
    Promise.all(
      missing.map((id) =>
        fetchOrderMarketers(id)
          .then((rows) => rows.find((m) => m.id === id))
          .catch(() => undefined),
      ),
    ).then((hits) => {
      if (cancelled) return;
      let found = false;
      for (const hit of hits) {
        if (!hit) continue;
        asyncLabels.current.set(`m:${hit.id}`, hit.label);
        found = true;
      }
      if (found) setLabelTick((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [merchantParam, canFilterMerchant]);

  const filters: FilterDef[] = React.useMemo(() => {
    const resolve = (prefix: string) => (v: string) =>
      asyncLabels.current.get(`${prefix}:${v}`);

    const fs: FilterDef[] = [
      {
        key: "search",
        label: t("table.filters"),
        kind: "search",
        placeholder: "Searching...",
      },
      // Renders beside the date range (FilterPanel special-cases this key).
      {
        key: "dateField",
        label: t("orders.filter.dateField"),
        kind: "select",
        options: [
          { value: "created", label: t("orders.dateField.created") },
          { value: "updated", label: t("orders.dateField.updated") },
          { value: "confirmed", label: t("orders.dateField.confirmed") },
          { value: "delivered", label: t("orders.dateField.delivered") },
          { value: "cancelled", label: t("orders.dateField.cancelled") },
          { value: "calls", label: t("orders.dateField.calls") },
        ],
      },
      {
        key: "type",
        label: t("col.type"),
        kind: "select",
        options: orderTypeFilterOptions(t("orders.typeGroup.services")),
      },
      ...(canFilterMerchant
        ? [
            {
              key: "merchantIds",
              label: t("orders.filter.marketer"),
              kind: "asyncmultiselect" as const,
              inlineCell: true,
              loadOptions: loadMarketers,
              resolveLabel: resolve("m"),
              placeholder: t("orders.filter.marketer"),
            },
          ]
        : []),
      ...(canAssign && agencyOptions.length > 0
        ? [
            {
              key: "agencyId",
              label: "Agency",
              kind: "select" as const,
              searchable: true,
              options: agencyOptions,
            },
          ]
        : []),
      ...(canAssign
        ? [
            {
              key: "agentId",
              label: t("orders.col.agent"),
              kind: "select" as const,
              searchable: true,
              options: [
                { value: UNASSIGNED_AGENT, label: t("orders.unassigned") },
                ...agentOptions,
              ],
            },
          ]
        : []),
      {
        key: "productIds",
        label: t("orders.filter.product"),
        kind: "asyncmultiselect",
        halfWidth: true,
        loadOptions: loadProducts,
        resolveLabel: resolve("p"),
        placeholder: t("orders.filter.product"),
      },
      {
        key: "skuIds",
        label: t("orders.filter.sku"),
        kind: "asyncmultiselect",
        halfWidth: true,
        loadOptions: loadSkus,
        resolveLabel: resolve("s"),
        placeholder: t("orders.filter.sku"),
      },
      ...(canSeeTraders
        ? [
            {
              key: "traderId",
              label: t("orders.filter.trader"),
              kind: "select" as const,
              searchable: true,
              options: traderOptions,
            },
          ]
        : []),
      {
        key: "cancelReasonId",
        label: t("orders.filter.cancelReason"),
        kind: "select",
        searchable: true,
        options: cancelReasons.map((r) => ({
          value: String(r.id),
          label: r.content,
        })),
      },
      {
        key: "countryId",
        label: t("col.country"),
        kind: "select",
        searchable: true,
        options: countries.map((c) => ({
          value: String(c.countryId),
          label: locale === "ar" ? c.nameAr : c.nameEn,
          icon: c.flagSvg ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.flagSvg} alt="" width={14} height={10} className="rounded-[2px]" />
          ) : undefined,
        })),
      },
      {
        key: "cityId",
        label: t("field.city"),
        kind: "asyncselect",
        dependsOn: "countryId",
        loadOptions: loadCities,
        resolveLabel: resolve("c"),
        placeholder: t("field.city"),
      },
      {
        // 080: delivered Payment-ON orders by cash-confirmed state.
        key: "payment",
        label: t("orders.filter.payment"),
        kind: "select",
        options: [
          { value: "unpaid", label: t("orders.unpaid") },
          { value: "paid", label: t("orders.paid") },
          { value: "refunded", label: t("orders.refunded") },
        ],
      },
      {
        key: "callCount",
        label: t("orders.filter.calls"),
        kind: "select",
        options: [
          ...Array.from({ length: 9 }, (_, n) => ({
            value: String(n),
            label: String(n),
          })),
          { value: "9plus", label: "9+" },
        ],
      },
    ];
    // On a coarse status view the status IS the view — a status filter on top
    // would only ever narrow it and reads as redundant. All / My keep it.
    if (showStats) {
      fs.splice(3, 0, {
        // `statuses` (plural), not `status`: the value is an array and it
        // rides the SAME `statuses: [OrderStatus!]` arg the coarse sidebar
        // views use, so `fetchOrders` needs no new plumbing.
        key: "statuses",
        label: t("col.status"),
        kind: "tagselect",
        placeholder: t("table.any"),
        options: [
          ...STATUS_OPTIONS.map((s) => ({
            value: s.value as string,
            label: t(s.labelKey),
          })),
          {
            value: FINISHED_OPTION,
            label: t("orders.filter.finished"),
            group: t("orders.filter.completion"),
          },
          {
            value: NOT_FINISHED_OPTION,
            label: t("orders.filter.notFinished"),
            group: t("orders.filter.completion"),
          },
        ],
      });
    }
    return fs;
  }, [
    canSeeTraders,
    traderOptions,
    t,
    locale,
    showStats,
    canAssign,
    canFilterMerchant,
    agentOptions,
    agencyOptions,
    countries,
    cancelReasons,
    loadMarketers,
    loadProducts,
    loadSkus,
    loadCities,
    labelTick,
  ]);

  const shownFilters = React.useMemo(
    () => (failedView ? filters.filter((f) => FAILED_FILTERS.includes(f.key)) : filters),
    [filters, failedView],
  );

  // Bulk "Unassign" — the mirror of Assign, so it lives right beside it in the
  // selection bar rather than as a per-row control. Clears `agent_id` in one
  // batch call; no dialog, because there is nothing to pick.
  const unassignSelected = React.useCallback(
    async (rows: OrderRow[]): Promise<void> => {
      const ids = rows.map((r) => r.id);
      try {
        const n = await assignOrders(ids, null);
        // Confirmed and later orders keep their agent; the server skips them.
        if (n > 0) notify.success(t("orders.assignCleared", { n }));
        if (n < ids.length) notify.warning(t("orders.assignLocked", { n: ids.length - n }));
        refresh();
      } catch (e) {
        notify.error((e as Error).message);
      }
    },
    [t, refresh],
  );

  // ── Row / bulk actions ───────────────────────────────────────────────────
  // View opens the quick-look POPUP (short, merchant-facing) and stays an inline
  // button. Everything a merchant can NEVER reach — Calls, Edit, Product Manager
  // — collapses into the shared "Options" trigger (`menu: true`), exactly like
  // the Users section. This changes NOTHING for a merchant: they hold none of
  // those grants, so all they ever saw (and still see) is the bare "View".
  const isMerchantUser = hasMerchantActions(user?.roleKey);
  const rowActions: Array<RowAction<OrderRow>> = [
    {
      key: "view",
      label: t("act.view"),
      icon: <EyeIcon />,
      tone: "success",
      onSelect: (o) => setViewFor(o.id),
      permission: "orders.view",
    },
    {
      // Straight to the "Add call" dialog — the SAME <AddCallDialog> the order
      // view page opens, nothing between the click and logging the attempt.
      // Gated on the grant the server uses for logging a contact
      // (`orders.status.advance`).
      key: "calls",
      label: t("orders.calls"),
      icon: <PhoneIcon />,
      tone: "warning",
      menu: true,
      onSelect: (o) => setCallsFor(o.id),
      permission: "orders.status.advance",
    },
    {
      // The order-view page is the "work on this order" surface — status,
      // client, lines, calls all live there. Gate it on the "I work orders"
      // grant, NOT `orders.view`: a merchant may only VIEW (the quick-look
      // popup above), never open the editable page.
      key: "edit",
      label: t("act.edit"),
      icon: <EditIcon />,
      tone: "primary",
      menu: true,
      onSelect: (o) => router.push(`${base}/${o.id}`),
      permission: "orders.status.advance",
    },
    {
      // Product Manager — the order-view page's Products section (add primary /
      // gift, up-sell, cross-sell, edit line, remove line) in a pop-up, without
      // leaving the queue. Reuses <ProductsCard> verbatim, so the rules and the
      // mutations are the SAME ones the full page runs. Gated on the exact grant
      // those mutations require server-side (`orders.items.edit`), so it is
      // invisible to a merchant.
      key: "product-manager",
      label: t("orders.productManager"),
      icon: <BoxIcon />,
      tone: "success",
      menu: true,
      onSelect: (o) => setProductMgrFor(o.id),
      permission: "orders.items.edit",
    },
    {
      // The carrier flow of this order's parcel. Only where a parcel can exist
      // (DIP and after). Admins find it in "Options"; for a merchant — whose only
      // other action is View — it is its own button.
      key: "tracking",
      label: t("orders.tracking"),
      icon: <TruckIcon />,
      tone: "danger",
      menu: !isMerchantUser,
      // Only when a parcel exists: an order without an AWB has nothing to track.
      hidden: (o) => !o.hasAwb,
      onSelect: (o) => router.push(`/shipment-tracking?order=${o.id}`),
      permission: "orders.view",
    },
    {
      key: "delete",
      label: t("act.delete"),
      icon: <TrashIcon />,
      tone: "danger",
      onSelect: (o) => setDeleteFor([o.id]),
      permission: "orders.delete",
    },
  ];

  const bulkActions: Array<BulkAction<OrderRow>> = [
    // Change status — one chosen target, applied per order through the same
    // transition the view page runs. Orders the target is illegal from are
    // skipped and listed; see BulkStatusDialog.
    {
      key: "status",
      label: t("orders.bulkStatus"),
      icon: <StatusSwapIcon />,
      onSelect: (rows) => setBulkStatusFor(rows.map((r) => r.id)),
      permission: "orders.status.advance",
    },
    // Assign and Unassign are a pair — both bulk-only, side by side.
    {
      key: "assign",
      label: t("orders.assign"),
      icon: <AssignIcon />,
      onSelect: (rows) => setAssignFor(rows.map((r) => r.id)),
      permission: "orders.viewAll",
    },
    {
      key: "unassign",
      label: t("orders.unassign"),
      icon: <AssignIcon />,
      onSelect: unassignSelected,
      permission: "orders.viewAll",
    },
    // Merchants Orders only: the flag is read nowhere else.
    ...(merchants
      ? [
          {
            key: "hide",
            label: t("orders.hide"),
            icon: <HideIcon />,
            onSelect: (rows: OrderRow[]) => setHideFor(rows.map((r) => r.id)),
            permission: "orders.viewAll",
          },
        ]
      : []),
    // Set as paid is BULK ONLY by the owner's rule: COD cash is confirmed in
    // batches from the queue, never order-by-order. Reset has a per-order twin on
    // the view page; this is the same unwind over a selection.
    {
      key: "set-paid",
      label: t("orders.setPaid"),
      icon: <StatusSwapIcon />,
      onSelect: (rows) => setBulkActionFor({ action: "paid", ids: rows.map((r) => r.id) }),
      permission: "orders.markPaid",
    },
    {
      key: "refund",
      label: t("orders.refund"),
      icon: <StatusSwapIcon />,
      tone: "danger",
      onSelect: (rows) => setBulkActionFor({ action: "refund", ids: rows.map((r) => r.id) }),
      permission: "orders.refund",
    },
    {
      key: "reset",
      label: t("orders.reset"),
      icon: <StatusSwapIcon />,
      tone: "danger",
      onSelect: (rows) => setBulkActionFor({ action: "reset", ids: rows.map((r) => r.id) }),
      permission: "orders.reset",
    },
    {
      key: "delete",
      label: t("act.delete"),
      icon: <TrashIcon />,
      tone: "danger",
      onSelect: (rows) => setDeleteFor(rows.map((r) => r.id)),
      permission: "orders.delete",
    },
  ];

  // Footer — the page's rows summed per currency, in the same widgets the
  // Product column uses: final price (warning), estimated profit (orange),
  // actual profit (success), fees owed (danger). Integer cents so a column of
  // 2-decimal strings never drifts. Rows with no badge simply add nothing.
  const ordersFooter = (rows: OrderRow[]): Partial<Record<string, React.ReactNode>> => {
    type Sum = { final: number; estimated: number; actual: number; fees: number };
    const bySymbol = new Map<string, Sum>();
    // The final-price (COD) sum counts only the statuses the Revenue card counts
    // (everything except cancelled / duplicated / returned), from the SAME list,
    // so the footer and the card cannot disagree about which orders are money. A
    // cancelled order's COD is never collected.
    const revenueStatuses = new Set<string>(cardGroupStatuses("revenue"));
    let calls = 0;
    for (const r of rows) {
      const sum =
        bySymbol.get(r.currencySymbol) ??
        { final: 0, estimated: 0, actual: 0, fees: 0 };
      if (revenueStatuses.has(r.status)) sum.final += Math.round(Number(r.payableTotal) * 100);
      if (r.profitKind && r.profitAmount !== null)
        sum[r.profitKind] += Math.round(Number(r.profitAmount) * 100);
      bySymbol.set(r.currencySymbol, sum);
      calls += r.callAttempts;
    }
    const money = (cents: number, sym: string) =>
      formatMoney((cents / 100).toFixed(2), sym);
    return {
      id: (
        <span className="whitespace-nowrap text-sm">
          {t("orders.foot.total")} ({rows.length})
        </span>
      ),
      product: (
        <div className="flex flex-col gap-1.5">
          {[...bySymbol.entries()].map(([sym, v]) => (
            <span key={sym} className="inline-flex flex-wrap items-center gap-1">
              <Pill tone="warning" title={t("orders.foot.final")}>
                {money(v.final, sym)}
              </Pill>
              {v.estimated !== 0 && (
                <Pill outline tone={v.estimated < 0 ? "danger" : "success"} title={t("orders.foot.estimated")}>
                  ≈ {money(Math.abs(v.estimated), sym)}
                </Pill>
              )}
              {v.actual !== 0 && (
                <Pill
                  tone={v.actual < 0 ? "danger" : "success"}
                  title={t("orders.foot.actual")}
                >
                  {money(Math.abs(v.actual), sym)}
                </Pill>
              )}
              {v.fees !== 0 && (
                <Pill tone="danger" title={t("orders.foot.fees")}>
                  {money(Math.abs(v.fees), sym)}
                </Pill>
              )}
            </span>
          ))}
        </div>
      ),
      calls: (
        <span className="whitespace-nowrap text-sm tabular-nums">{calls}</span>
      ),
    };
  };

  // Cold Orders: same permission as Orders. Has it → in. Doesn't → 403.
  if (cold && user && !(user.permissions ?? []).includes("orders.view")) {
    return <ErrorState code={403} showBack homeHref="/orders" />;
  }

  if (failedView && user && !(user.permissions ?? []).includes("orders.failedShipping.view")) {
    return <ErrorState code={403} showBack homeHref="/orders" />;
  }

  return (
    <div className="space-y-4">
      {showStats && (
        <OrderStatusStrip
          agentId={view === "mine" ? meId : null}
          defaultDatePreset={ORDERS_DATE_PRESET}
          refreshKey={refreshKey}
        />
      )}

      <DataTable<OrderRow>
        title={
          cold || merchants
            ? view === "all"
              ? t(cold ? "nav.coldOrders" : "nav.merchantsOrders")
              : `${t(cold ? "nav.coldOrders" : "nav.merchantsOrders")} · ${t(VIEW_TITLE[view])}`
            : t(VIEW_TITLE[view])
        }
        footer={failedView ? false : ordersFooter}
        // The totals widgets (price, estimate, actual, fees) were wrapping two to a
        // row inside the narrow Product cell while Status/Agent/Merchant sat empty
        // beside it. Borrow those three empty cells.
        footerSpan={{ product: 4 }}
        columns={columns}
        filters={shownFilters}
        rowKey={(o) => o.id}
        load={load}
        refreshKey={refreshKey}
        // Failed Shipping has no date window: an old stuck order must not hide.
        showDate={!failedView}
        // The queue lands on the last 90 days — the working window for almost
        // every order task. Widen via the date control for history.
        defaultDatePreset={failedView ? undefined : ORDERS_DATE_PRESET}
        exportKind={failedView ? undefined : "orders"}
        // Orders that arrived from outside the staff in the last 48h. Shown on
        // every `?view=` of this page for the same reason as Users above — the
        // counter is about the section, not the open slice.
        signalSection="order"
        exportArgs={exportArgs}
        exportColumns={
          canSeeTraders
            ? ORDER_EXPORT_COLUMNS
            : ORDER_EXPORT_COLUMNS.filter((c) => c.key !== "trader")
        }
        rowActions={rowActions}
        // "status" is the retry: move the ticked orders to DIP again.
        bulkActions={failedView ? bulkActions.filter((a) => a.key === "status") : bulkActions}
        /*
          The two doors into the section, each behind its OWN permission.
          `orders.create` is the ordinary grant — one order, typed by whoever
          took the call. `orders.import` is supervisory: one mis-picked merchant
          on the wizard's confirm step writes two thousand rows against the
          wrong account, so it is granted deliberately and to fewer people.
          <DataTable> hides an action whose permission the caller lacks, so an
          agent simply never sees Import.
        */
        headerActions={failedView ? [] : [
          {
            key: "import",
            label: t("act.importOrders"),
            href: `${base}/import`,
            variant: "outline",
            permission: "orders.import",
            icon: <UploadIcon />,
          },
          {
            key: "create",
            label: t("act.createOrder"),
            href: `${base}/create`,
            variant: "primary",
            permission: "orders.create",
            icon: <PlusIcon />,
          },
        ]}
      />

      <AssignOrderDialog
        key={`assign:${assignFor?.join(",") ?? "none"}`}
        open={assignFor !== null}
        orderIds={assignFor ?? []}
        onClose={() => setAssignFor(null)}
        onDone={refresh}
      />

      <BulkStatusDialog
        key={`bulk:${bulkStatusFor?.join(",") ?? "none"}`}
        open={bulkStatusFor !== null}
        orderIds={bulkStatusFor ?? []}
        onClose={() => setBulkStatusFor(null)}
        onDone={refresh}
      />

      <BulkOrdersActionDialog
        key={`bulkact:${bulkActionFor?.action ?? "none"}:${bulkActionFor?.ids.join(",") ?? ""}`}
        open={bulkActionFor !== null}
        action={bulkActionFor?.action ?? "paid"}
        orderIds={bulkActionFor?.ids ?? []}
        onClose={() => setBulkActionFor(null)}
        onDone={refresh}
      />

      <ConfirmDialog
        open={hideFor !== null}
        onClose={() => setHideFor(null)}
        title={t("orders.hideTitle", { n: hideFor?.length ?? 0 })}
        body={t("orders.hideBody")}
        confirmLabel={t("orders.hide")}
        t={t}
        onConfirm={async () => {
          const n = await bulkHideOrders(hideFor ?? []);
          notify.success(t("orders.hideDone", { n }));
          refresh();
        }}
      />

      <OrderQuickView
        key={`view:${viewFor ?? "none"}`}
        open={viewFor !== null}
        orderId={viewFor}
        onClose={() => setViewFor(null)}
        onChanged={refresh}
      />

      {reviewFor !== null && (
        <FinalPriceDecisionDialog
          key={`fpr:${reviewFor.requestId}`}
          requestId={reviewFor.requestId}
          currency={reviewFor.currency}
          canDecide={user?.permissions.includes("orders.finalTotal.edit") ?? false}
          onClose={() => setReviewFor(null)}
          onDone={refresh}
        />
      )}
      {flowFor !== null && (
        <OrderStatusFlowDialog
          key={`flow:${flowFor}`}
          open
          orderId={flowFor}
          onClose={() => setFlowFor(null)}
        />
      )}
      {historyFor !== null && (
        <OrderCallsHistoryById
          key={`hist:${historyFor}`}
          orderId={historyFor}
          onClose={() => setHistoryFor(null)}
        />
      )}

      {totalsFor !== null && (
        <OrderTotalsDialog
          key={`totals:${totalsFor}`}
          orderId={totalsFor}
          onClose={() => setTotalsFor(null)}
          onChanged={refresh}
        />
      )}

      <OrderProductManagerDialog
        key={`pm:${productMgrFor ?? "none"}`}
        open={productMgrFor !== null}
        orderId={productMgrFor}
        onClose={() => setProductMgrFor(null)}
        onChanged={refresh}
      />

      {callsFor !== null && (
        <AddCallDialog
          orderId={callsFor}
          onClose={() => setCallsFor(null)}
          onLogged={refresh}
        />
      )}

      <OrderDeleteDialog
        key={`delete:${deleteFor?.join(",") ?? "none"}`}
        open={deleteFor !== null}
        orderIds={deleteFor ?? []}
        onClose={() => setDeleteFor(null)}
        onDone={refresh}
      />
    </div>
  );
}
