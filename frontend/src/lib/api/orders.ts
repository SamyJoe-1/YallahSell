import { gql } from "../graphql";
import { symbolLabel } from "@/lib/currency";
import type { MessageKey } from "../i18n";
import type { PageInfo, TablePage } from "@/components/table/types";
import type { Place } from "./geo";

/**
 * Orders.
 *
 * Its own file rather than part of `admin.ts`, matching `finance.ts` and
 * `integrations.ts`: the backend surface is its own module and one file per API
 * module keeps "where does this query live" answerable.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EVERY MONEY FIELD IS A STRING AND MUST STAY ONE
 * ─────────────────────────────────────────────────────────────────────────────
 * The API returns DECIMAL(12,2) as a string precisely so it does not pass
 * through an IEEE double. `Number(row.grandTotal)` here would undo that at the
 * last step and render 1234.5600000000001. Format for display with
 * `formatMoney` below; never coerce.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE LIST IS A STANDARD ADMIN LIST
 * ─────────────────────────────────────────────────────────────────────────────
 * `orders` takes the same `AdminListArgs` (page / perPage / search / sort /
 * dir / date window) as every other section plus the order filters, and returns
 * `{ rows, pageInfo }`. The frontend renders it on the shared `<DataTable>`.
 * The per-status strip still has its own cached query (`fetchOrderStatusCounts`).
 */

export type OrderType =
  | "drop_shipping"
  | "call_center"
  | "logistic"
  | "full_operation";

export type OrderStatus =
  | "pending"
  | "processing"
  | "no_answer"
  | "duplicated"
  | "cancelled"
  | "confirmed"
  | "wfd"
  | "dip"
  | "delivered"
  | "returned"
  | "delayed";

/**
 * Dispatch sub-stage — a label UNDER `wfd`, `logistic` orders only. NOT a
 * status: it moves no stock and no money. Null for every other type/status.
 */
export type DispatchStage = "label_created" | "preparing" | "ready";

export type OrderItemKind = "primary" | "up_sell" | "cross_sell" | "free_gift";
export type ContactChannel = "phone" | "whatsapp" | "email";
export type ContactResult = "answered" | "no_answer" | "sent";

/** `orders.payment` (094): unpaid → paid (Set as paid) → refunded (Refund). */
export type OrderPayment = "unpaid" | "paid" | "refunded";

export interface OrderRow {
  id: string;
  /** The integration's / sheet's own order number; null for in-house orders. */
  reference: string | null;
  type: OrderType;
  status: OrderStatus;
  /**
   * An i18n KEY, not a label — logistics-only orders read wfd/dip differently.
   * Typed as MessageKey so a status the dictionary has no translation for is a
   * COMPILE error here rather than a raw `status.foo` rendered at an agent.
   */
  statusLabelKey: MessageKey;
  /**
   * Dispatch sub-stage — non-null ONLY for a logistic order in `wfd`. Lets the
   * queue show "Label Created" (untouched) apart from "Preparing"/"Ready".
   */
  dispatchStage: DispatchStage | null;
  dispatchStageLabelKey: MessageKey | null;
  countryId: number;
  currencyCode: string;
  /** Display glyph for `currencyCode` (country's symbol, code as fallback). */
  currencySymbol: string;
  merchantId: string;
  /**
   * Merchant identity, app-wide format: `#<id>` for everyone, `#<id> <username>`
   * for a `users.viewPii` holder. Built server-side per request — the username
   * half is gone for a viewer without the grant. Nullable only defensively.
   */
  merchantLabel: string | null;
  /** The order has a carrier AWB — gates the row's Tracking action. */
  hasAwb: boolean;
  /** Latest carrier sub-status — set only while the order is in DIP. */
  qsSubstatus: string | null;
  /** Why the last move to DIP failed (WFD only, admins only). */
  shipFailMessage: string | null;
  shipFailAt: string | null;
  shipFailSource: string | null;
  agentId: string | null;
  /** When the operator was set. NULL when unassigned / never assigned. */
  assignedAt: string | null;
  /** 119 — the fee profile's ID prefix, shown before the id. NULL = none. */
  idPrefix: string | null;
  idSuffix: string | null;
  clientName: string;
  /** The NATIONAL part only — the dial prefix is `clientPhoneCode`. */
  clientPhone: string;
  /** Dial code without the leading '+' (e.g. "966"). Empty string when unknown. */
  clientPhoneCode: string;
  grandTotal: string;
  /** finalTotal ?? grandTotal — what the customer actually pays. Decimal string. */
  payableTotal: string;
  /** Pending final-price request id (121) — drives the pen icon + heartbeat. */
  finalRequestId: string | null;
  /** Queue money badge: estimated / actual profit, or fees owed. NULL = none. */
  profitKind: "estimated" | "actual" | "fees" | null;
  profitAmount: string | null;
  /** The storefront this order came from. NULL for in-house orders. */
  integrationId: string | null;
  /** First primary line's product title. NULL when the order has no line yet. */
  firstProductEn: string | null;
  firstProductAr: string | null;
  callAttempts: number;
  noAnswerStreak: number;
  stockManaged: boolean;
  financeManaged: boolean;
  /** 094 (was boolean `paid`): delivered + financeManaged + `unpaid` = awaiting payment. */
  payment: OrderPayment;
  createdAt: string;
  updatedAt: string;
  /** Finished for its type (call center: confirmed/cancelled; others: delivered[paid]/returned). NULL = open. */
  finishedAt: string | null;
}

export interface OrderItemRow {
  id: string;
  skuId: string;
  productId: number;
  /** The human SKU code — what the pill shows, not the numeric id. */
  skuCode: string;
  titleEn: string;
  titleAr: string;
  variety: string | null;
  thumbnail: string | null;
  kind: OrderItemKind;
  qty: number;
  unitCost: string;
  /** NULL on primary lines — their revenue is the order-level total. */
  unitPrice: string | null;
  /**
   * Basis points of MARKUP over `unitCost` that produced `unitPrice` — 4000 is
   * the drop-shipping rule, trader price +40%. 0 means the number was set
   * outright: every wholesale line, and every operator override.
   */
  rateBp: number;
  lineTotal: string;
  /**
   * MAY THIS PRIMARY LINE STILL OFFER AN UP-SELL / A CROSS-SELL?
   *
   * Decided by the server, from the same facts the picker and the add mutation
   * use, and never re-derived here. Drop-shipping always allows an up-sell (the
   * price is trader+40%, derived, and cannot be missing); wholesale allows one
   * only where the merchant has set a price. Cross-sell needs at least one
   * active link in this order's merchant scope — and, on wholesale, a priced
   * target behind it.
   *
   * False on every non-primary line, which carries neither button anyway.
   */
  canUpsell: boolean;
  canCrossSell: boolean;
  /**
   * May an operator type a price over this line? (035)
   *
   * TRUE only on a priced line of a DROP-SHIPPING order — our stock, our margin
   * to give away, and never below the country floor the server enforces. FALSE
   * on every Services line: the merchant owns the stock and therefore owns the
   * number. Server-decided, never inferred here.
   */
  priceEditable: boolean;
  /**
   * The price the server would use for an up-sell of this PRIMARY line's SKU —
   * stored platform price, else the drop-shipping country auto-uplift. The
   * add-up-sell dialog pre-fills its editable Unit price box with this. NULL
   * when nothing resolves, and on non-primary lines.
   */
  upsellPrice: string | null;
  /**
   * DISPLAY ONLY (043). Per-piece primary price = `primaryTotal ÷ qty`, one
   * decimal — so the line table agrees with the COD in the totals. Set ONLY on
   * the sole primary line of a single-product order; NULL otherwise and on
   * non-primary lines. Never settles anything.
   */
  primaryUnitPrice: string | null;
  /**
   * The per-piece `cost + operation` floor for this primary line (043). Present
   * only alongside `primaryUnitPrice` (sole primary line, drop-shipping); NULL
   * otherwise. The line-edit price field blocks below this on confirm, and the
   * server re-checks `primaryTotal >= floor * qty` on save.
   */
  primaryMinPrice: string | null;
}

export interface OrderContactRow {
  id: string;
  channel: ContactChannel;
  result: ContactResult;
  note: string | null;
  agentId: string | null;
  /** Resolved server-side in one batched query. NULL for a system-logged call. */
  agentLabel: string | null;
  /**
   * WHEN THE CALL HAPPENED — not when the row was written. The card stack is
   * ordered by this, so an agent logging the morning's call after lunch does
   * not push it above one that happened since.
   */
  occurredAt: string;
  createdAt: string;
}

export interface OrderMoney {
  primaryTotal: string;
  liftTotal: string;
  grandTotal: string;
  primaryCostTotal: string;
  liftCostTotal: string;
  freeGiftCost: string;
  deliveryFee: string;
  /** Return-to-origin fee. Non-zero only on a returned drop-shipping order. */
  rtoFee: string;
  /**
   * Call-center operation fee. Non-zero only on a DELIVERED drop-shipping
   * order; rides alongside deliveryFee (both apply to a delivered order).
   */
  callcenterFee: string;
  /**
   * The drop-shipping Operation line in force given status: deliveryFee +
   * callcenterFee once delivered, rtoFee once returned, "0.00" before either.
   * Non-drop orders itemise `fees` instead.
   */
  operationFee: string;
  /**
   * Drop-shipping only. The live country/product delivery + call-center rate,
   * read-only and never settled — the Operation estimate to show BEFORE the
   * order reaches delivered/returned (`operationFee` stays "0.00" until then).
   * Same figure `operationFee` will snapshot once delivered. Null otherwise.
   */
  estimatedOperationFee: string | null;
  /**
   * Drop-shipping: the per-unit up-sell / cross-sell fee from the dropshipping
   * fee profile — accrued once billed, projected before. "0.00" when none.
   */
  liftFee: string;
  /** The lines behind `liftFee`, each labelled with its per-item rate. */
  liftFeeLines: { feeKey: string; label: string; amount: string }[];
  liftSplitBp: number;
  marketerPrimaryNet: string;
  marketerLiftNet: string;
  companyLiftNet: string;
  payout: string;
  giftOverflow: string;
  feesTotal: string | null;
  /** 130 — the AGENCY charged this order's fees (Billing on agency), or null = the merchant. */
  feePayerId?: string | null;
  isSettled: boolean;
  /** Drop-shipping Merchant block — Σ(unitCost × qty) over every line kind. */
  productCost: string;
  /** Projected marketerPrimaryNet. */
  primaryProfit: string;
  /** Projected payout (primary + marketer lift). */
  totalProfit: string;
  /** Projected companyLiftNet — shown only when > 0, drop-shipping only. */
  platformShare: string;
  /** Non-drop Merchant "Profit" line: payableTotal − feesTotal. */
  merchantNet: string;
  /** Operator override of what the customer pays. NULL = no override. */
  finalTotal: string | null;
  /** What to collect: `finalTotal ?? grandTotal`, resolved server-side. */
  payableTotal: string;
  /** Lift as a percentage of the declared total, one decimal, as a string. */
  liftPercent: string;
}

/** The storefront that sent the lead. NULL on an in-house order. */
export interface OrderStore {
  id: string;
  label: string;
  platform: string;
  url: string | null;
}

/**
 * What THIS user may do to THIS order — permissions × state machine, decided
 * by the server.
 *
 * The page renders what it is handed and never ANDs a permission with a status
 * itself: that combination IS the state machine, and a second copy of it in the
 * browser is the one that offers a button the API then refuses.
 */
export interface OrderCapabilities {
  editItems: boolean;
  editClient: boolean;
  editPrimaryTotal: boolean;
  /** `orders.sellPrice.edit` — change an up-sell / cross-sell unit price. */
  editSellPrice: boolean;
  editFinalTotal: boolean;
  /** May "Send to Review" instead of saving (no direct final-price edit). */
  requestFinalTotal: boolean;
  advanceStatus: boolean;
  cancelOrder: boolean;
  backToPending: boolean;
  resetOrder: boolean;
  logContact: boolean;
  /** May move the dispatch sub-stage forward (logistic order in wfd). */
  advanceDispatch: boolean;
  viewFees: boolean;
  viewMarketerFinance: boolean;
  viewCompanyFinance: boolean;
  /**
   * Legacy: was the gate on the merchant chip. The chip is now always shown
   * (`merchantLabel` is `#<id>` for everyone, `#<id> <username>` with
   * `users.viewPii`), so this flag is no longer consumed by the UI. Still sent
   * for wire compatibility; tracks `orders.viewAll`.
   */
  viewMerchant: boolean;
}

export interface OrderDetail {
  id: string;
  type: OrderType;
  status: OrderStatus;
  statusLabelKey: MessageKey;
  /** Dispatch sub-stage — logistic + wfd only, null everywhere else. */
  dispatchStage: DispatchStage | null;
  dispatchStageLabelKey: MessageKey | null;
  epoch: number;
  countryId: number;
  /** Null on a document cached before the field existed. */
  countryName: string | null;
  /** The carrier AWB when the order has one. */
  qsAwb: string | null;
  /** Latest carrier sub-status — set only while the order is in DIP. */
  qsSubstatus: string | null;
  /** Why the last move to DIP failed (WFD only, admins only). */
  shipFailMessage: string | null;
  shipFailAt: string | null;
  shipFailSource: string | null;
  currencyCode: string;
  /** Display glyph for `currencyCode` (country's symbol, code as fallback). */
  currencySymbol: string;
  merchantId: string;
  /**
   * The merchant identity, app-wide format: `#<id>` for everyone, `#<id>
   * <username>` for a `users.viewPii` holder. Effectively always present now;
   * the nullable type is kept only as a defensive fallback.
   */
  merchantLabel: string | null;
  agentId: string | null;
  feeProfileId: number | null;
  /** 119 — shown before the id in the quick-view pop-up. NULL = none. */
  idPrefix: string | null;
  idSuffix: string | null;
  stockManaged: boolean;
  financeManaged: boolean;
  /** 094: COD payment state. */
  payment: OrderPayment;
  /** Delivered + Payment ON + unpaid: figures are an estimate, wallet untouched. */
  awaitingPayment: boolean;
  clientName: string;
  /** The NATIONAL part only — the prefix is `clientPhoneCode`. */
  clientPhone: string;
  clientPhoneCode: string;
  /** Canonical digits, code + national. What duplicate detection matches on. */
  clientPhoneE164: string;
  clientPhoneAlt: string | null;
  clientEmail: string | null;
  clientCity: Place | null;
  clientArea: Place | null;
  clientNationalAddress: string | null;
  clientAddress: string | null;
  /** Decimal STRINGS. Never parse these into a Float. */
  clientLat: string | null;
  clientLng: string | null;
  clientNote: string | null;
  clientId: string | null;

  store: OrderStore | null;
  extra: Array<{ key: string; value: string }>;
  callAttempts: number;
  noAnswerStreak: number;
  cancelReason: string | null;
  items: OrderItemRow[];
  contacts: OrderContactRow[];
  fees: Array<{ feeKey: string; label: string; amount: string }>;
  /** Fees delivery WILL charge (fee-profile orders still open). Empty otherwise. */
  estimatedFees: Array<{ feeKey: string; label: string; amount: string }>;
  /** The fee profile's CURRENT Payment flag; true for drop-shipping. */
  paymentOn: boolean;
  money: OrderMoney;
  /**
   * Capabilities come from the SERVER. The client renders the buttons it is
   * given and never re-implements the transition table — two copies drift, and
   * the copy in the browser is the one that offers an illegal move.
   */
  nextStatuses: OrderStatus[];
  /** Dispatch stages still reachable from here — the sub-ladder inside `wfd`. */
  nextDispatchStages: DispatchStage[];
  itemsEditable: boolean;
  canBackToPending: boolean;
  can: OrderCapabilities;
  createdAt: string;
  confirmedAt: string | null;
  stockAppliedAt: string | null;
  financeSettledAt: string | null;
  /**
   * The call-back date, set only while `status = 'delayed'` — cleared by the
   * server the moment the order leaves that status for any other one. Date-only
   * on the wire but carried as the same ISO string every other date field uses.
   */
  delayedTo: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Display helpers
// ─────────────────────────────────────────────────────────────────────────────

export const TYPE_LABEL: Record<OrderType, string> = {
  drop_shipping: "Drop-shipping",
  call_center: "Call Center",
  logistic: "Logistics",
  full_operation: "Full Operation",
};

/**
 * UI-only filter value for the "Services" group (Call Center + Logistic + All).
 * The API has no such type — it takes `types: [...]` — so it is expanded here,
 * at the edge, by `typeVars`.
 */
export const SERVICES_GROUP = "services";
export const SERVICE_TYPES: OrderType[] = ["call_center", "logistic", "full_operation"];

/** Order-type filter options, grouped: Drop-shipping on its own, then Services. */
export function orderTypeFilterOptions(
  servicesLabel = "Services",
): Array<{ value: string; label: string; group?: string }> {
  return [
    { value: "drop_shipping", label: TYPE_LABEL.drop_shipping },
    { value: SERVICES_GROUP, label: servicesLabel + " (all)", group: servicesLabel },
    ...SERVICE_TYPES.map((ty) => ({
      value: ty,
      // Filter only: the Full Operation type reads "All" inside the Services group.
      label: ty === "full_operation" ? "All" : TYPE_LABEL[ty],
      group: servicesLabel,
    })),
  ];
}

/** Filter value → GraphQL `type` / `types` variables. */
export function typeVars(v: string | null | undefined): {
  type?: string;
  types?: OrderType[];
} {
  if (!v) return {};
  return v === SERVICES_GROUP ? { types: SERVICE_TYPES } : { type: v };
}

/**
 * One colour per order type — the Type column renders inside a widget, not as
 * bare text, so each type reads at a glance.
 */
export const TYPE_TONE: Record<OrderType, OrderTone> = {
  drop_shipping: "info",
  call_center: "warning",
  logistic: "success",
  full_operation: "neutral",
};

/**
 * The Status column shows ONE canonical name per status, the same in every
 * context — never the logistics-only relabel (`statusLabelKey` still carries
 * that for screens that want it). "wfd"/"dip" are spelled out; the raw enum
 * value is never shown to a user.
 *
 * These are the BASE `status.*` i18n keys — the vocabulary, before any
 * per-type override.
 */
export const STATUS_KEY: Record<OrderStatus, MessageKey> = {
  pending: "status.pending",
  processing: "status.processing",
  no_answer: "status.no_answer",
  duplicated: "status.duplicated",
  cancelled: "status.cancelled",
  confirmed: "status.confirmed",
  wfd: "status.wfd",
  dip: "status.dip",
  delivered: "status.delivered",
  returned: "status.returned",
  delayed: "status.delayed",
};

/**
 * Tone per status. `no_answer` is amber rather than red on purpose: it is a
 * state the agent can still rescue, and colouring it as a failure makes a
 * queue of recoverable orders look like a queue of dead ones.
 */
export type OrderTone = "neutral" | "success" | "danger" | "warning" | "info";

export const STATUS_TONE: Record<OrderStatus, OrderTone> = {
  pending: "neutral",
  processing: "info",
  no_answer: "warning",
  duplicated: "neutral",
  cancelled: "danger",
  confirmed: "success",
  wfd: "info",
  dip: "info",
  delivered: "success",
  returned: "danger",
  // Same rationale as `no_answer`: a call-center parking state the agent can
  // still rescue on the call-back date, not a failure.
  delayed: "warning",
};

/**
 * Money for display. Formats a decimal STRING without ever parsing it as a
 * float — the string already carries exactly two decimals from the API, so the
 * only work is grouping the integer part.
 */
export function formatMoney(value: string, currency?: string): string {
  const negative = value.startsWith("-");
  const [whole, frac = "00"] = (negative ? value.slice(1) : value).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = `${negative ? "-" : ""}${grouped}.${frac}`;
  return currency ? `${body} ${symbolLabel(currency)}` : body;
}

// ─────────────────────────────────────────────────────────────────────────────
// Queries
// ─────────────────────────────────────────────────────────────────────────────

const ORDER_ROW_FIELDS = `
  id reference type status statusLabelKey dispatchStage dispatchStageLabelKey
  countryId currencyCode currencySymbol
  merchantId merchantLabel hasAwb qsSubstatus shipFailMessage shipFailAt shipFailSource agentId assignedAt clientName clientPhone clientPhoneCode
  idPrefix idSuffix grandTotal payableTotal finalRequestId profitKind profitAmount integrationId firstProductEn firstProductAr
  callAttempts noAnswerStreak stockManaged financeManaged payment createdAt updatedAt finishedAt
`;

/**
 * Extra `orders`/`orderStatusCounts` args on top of the shared admin-list block
 * (page / perPage / search / sort / dir / date). `statuses` is the coarse
 * sidebar view — Processing (processing + no_answer), Shipping (wfd + dip) —
 * and the server lets it win over `status`. `agentId` is what the "My Orders"
 * view pins to the caller.
 */
const ORDER_FILTER_VARS =
  "$status: OrderStatus, $statuses: [OrderStatus!], $finished: Boolean, $finishedOnly: Boolean, $type: OrderType, $types: [OrderType!], " +
  "$countryId: Int, $cityId: ID, $agentId: ID, $unassigned: Boolean, $merchantId: ID, $merchantIds: [ID!], $agencyId: ID, " +
  "$cancelReasonId: Int, $productIds: [Int!], $skuIds: [ID!], $traderId: Int, " +
  "$callCount: String, $payment: String, $dateField: OrderDateField, $cold: Boolean, $skipHidden: Boolean, $failedShipping: Boolean";
const ORDER_FILTER_ARGS =
  "status: $status, statuses: $statuses, finished: $finished, finishedOnly: $finishedOnly, type: $type, types: $types, countryId: $countryId, " +
  "cityId: $cityId, agentId: $agentId, unassigned: $unassigned, merchantId: $merchantId, merchantIds: $merchantIds, agencyId: $agencyId, " +
  "cancelReasonId: $cancelReasonId, productIds: $productIds, skuIds: $skuIds, traderId: $traderId, " +
  "callCount: $callCount, payment: $payment, dateField: $dateField, cold: $cold, skipHidden: $skipHidden, failedShipping: $failedShipping";

const LIST_VARS =
  "$page: Int, $perPage: Int, $search: String, $sort: String, $dir: SortDir, " +
  "$datePreset: DatePreset, $dateFrom: String, $dateTo: String";
const LIST_ARGS =
  "page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir, " +
  "datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo";

const EXCLUDE_KEYS = [
  "search", "status", "finished", "type", "country", "city", "merchant", "agent",
  "cancelReason", "product", "sku", "trader", "callCount", "payment",
];

/**
 * `?reverse=1` → the filters that exclude instead of select. What the view or a
 * card pins is not one of the user's filters, so it is never reversed.
 * `undefined` (the normal case) leaves every request exactly as it is.
 */
export function reverseExclude(
  q: URLSearchParams,
  pinned: { status?: boolean; agent?: boolean },
): string[] | undefined {
  if (q.get("reverse") !== "1") return undefined;
  return EXCLUDE_KEYS.filter(
    (k) => !(k === "status" && pinned.status) && !(k === "agent" && pinned.agent),
  );
}

/** Extra operation text, only when something is excluded. */
export const excludeVar = (on: unknown): string => (on ? ", $exclude: [String!]" : "");
export const excludeArg = (on: unknown): string => (on ? ", exclude: $exclude" : "");

/**
 * "Finished" / "Not Finished" (with / without the ✓) sit among the options of the
 * Status filter but are NOT order statuses: they travel as their own `finished`
 * arg, never inside `statuses`.
 */
export const FINISHED_OPTION = "finished";
export const NOT_FINISHED_OPTION = "not_finished";
export function statusVars(picked: string[]): {
  statuses?: string[];
  finished?: boolean;
} {
  const yes = picked.includes(FINISHED_OPTION);
  const no = picked.includes(NOT_FINISHED_OPTION);
  // Both together are every order: no filter at all.
  if (yes && no) return {};
  const statuses = picked.filter(
    (s) => s !== FINISHED_OPTION && s !== NOT_FINISHED_OPTION,
  );
  return {
    statuses: statuses.length ? statuses : undefined,
    finished: yes ? true : no ? false : undefined,
  };
}

/** The "Unassigned" option of the Agent filter: not an agent id, sent as `unassigned`. */
export const UNASSIGNED_AGENT = "unassigned";
export function agentVars(picked: string | null | undefined): {
  agentId?: string;
  unassigned?: boolean;
} {
  if (picked === UNASSIGNED_AGENT) return { unassigned: true };
  return picked ? { agentId: picked } : {};
}

/** The `<DataTable>` state, plus the view's pinned `statuses` / `agentId`. */
function listVars(q: URLSearchParams): Record<string, unknown> {
  return {
    page: Number(q.get("page") ?? 1) || 1,
    perPage: Number(q.get("perPage") ?? 25) || 25,
    search: q.get("search") || undefined,
    sort: q.get("sort") || undefined,
    dir: q.get("dir") === "asc" ? "asc" : "desc",
    datePreset: q.get("date") || "all",
    dateFrom: q.get("from") || undefined,
    dateTo: q.get("to") || undefined,
    status: q.get("status") || undefined,
    ...statusVars(q.getAll("statuses")),
    ...typeVars(q.get("type")),
    countryId: q.get("countryId") ? Number(q.get("countryId")) : undefined,
    cityId: q.get("cityId") || undefined,
    ...agentVars(q.get("agentId")),
    ...(q.get("unassigned") === "1" ? { unassigned: true } : {}),
    merchantIds: q.getAll("merchantIds").length ? q.getAll("merchantIds") : undefined,
    agencyId: q.get("agencyId") || undefined,
    cancelReasonId: q.get("cancelReasonId")
      ? Number(q.get("cancelReasonId"))
      : undefined,
    productIds: q.getAll("productIds").length
      ? q.getAll("productIds").map(Number)
      : undefined,
    skuIds: q.getAll("skuIds").length ? q.getAll("skuIds") : undefined,
    traderId: q.get("traderId") ? Number(q.get("traderId")) : undefined,
    callCount: q.get("callCount") || undefined,
    payment: q.get("payment") || undefined,
    // Cold Orders (`/orders/cold`): the page injects this; it is never typed in.
    cold: q.get("cold") === "1" ? true : undefined,
    // Merchants Orders (`/orders/merchants`) only: hidden orders are left out.
    skipHidden: q.get("skipHidden") === "1" ? true : undefined,
    // The Failed Shipping view (`?view=failed`) — injected by the page too.
    failedShipping: q.get("failedShipping") === "1" ? true : undefined,
    // A status card + "Finished" / "Not Finished": both must hold. Injected by
    // the page too.
    finishedOnly: q.has("finishedOnly")
      ? q.get("finishedOnly") === "1"
      : undefined,
    // `created` is the server default — omit it so it never bloats the URL.
    dateField:
      q.get("dateField") && q.get("dateField") !== "created"
        ? q.get("dateField")
        : undefined,
  };
}

export function fetchFailedShippingCount(): Promise<number> {
  return gql<{ failedShippingCount: number }>(
    `query FailedShippingCount { failedShippingCount }`,
    {},
    { auth: true },
  ).then((r) => r.failedShippingCount);
}

export function fetchOrders(
  q: URLSearchParams,
  exclude?: string[],
): Promise<TablePage<OrderRow>> {
  return gql<{ orders: { rows: OrderRow[]; pageInfo: PageInfo } }>(
    `query Orders(${LIST_VARS}, ${ORDER_FILTER_VARS}${excludeVar(exclude)}) {
       orders(${LIST_ARGS}, ${ORDER_FILTER_ARGS}${excludeArg(exclude)}) {
         rows { ${ORDER_ROW_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    exclude ? { ...listVars(q), exclude } : listVars(q),
    { auth: true },
  ).then((r) => r.orders);
}

/**
 * Everything the count query takes — the SAME window and filters as `orders`
 * MINUS the status axis. The strip's cards ARE the status filter, and each card
 * must keep showing its own group's count no matter which one is active, so
 * `status` / `statuses` are deliberately not forwarded. Every other filter the
 * table is showing (date window, type, country, city, merchant, product, call
 * count, date field…) IS, so the cards always sum the exact rows the table
 * lists.
 */
const COUNT_VARS =
  "$status: OrderStatus, $statuses: [OrderStatus!], $finished: Boolean, $finishedOnly: Boolean, " +
  "$search: String, $datePreset: DatePreset, $dateFrom: String, $dateTo: String, " +
  "$type: OrderType, $types: [OrderType!], $countryId: Int, $cityId: ID, $agentId: ID, $unassigned: Boolean, " +
  "$merchantId: ID, $merchantIds: [ID!], $agencyId: ID, $cancelReasonId: Int, $productIds: [Int!], $skuIds: [ID!], " +
  "$traderId: Int, $callCount: String, $payment: String, $dateField: OrderDateField, $cold: Boolean, $skipHidden: Boolean";
const COUNT_ARGS =
  "status: $status, statuses: $statuses, finished: $finished, finishedOnly: $finishedOnly, " +
  "search: $search, datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo, " +
  "type: $type, types: $types, countryId: $countryId, cityId: $cityId, agentId: $agentId, unassigned: $unassigned, " +
  "merchantId: $merchantId, merchantIds: $merchantIds, agencyId: $agencyId, cancelReasonId: $cancelReasonId, productIds: $productIds, skuIds: $skuIds, " +
  "traderId: $traderId, callCount: $callCount, payment: $payment, dateField: $dateField, cold: $cold, skipHidden: $skipHidden";

/**
 * Per-status counts for the strip above the queue.
 *
 * Takes the live table query string so the numbers track the table 1:1 — the
 * `?date=` window included. `overrides` carries the "My Orders" agent pin, which
 * the sidebar view injects and never puts in the URL.
 */
export interface OrderMoneyBlock {
  count: number;
  localAmount: string;
  usdAmount: string;
  /** Single currency → its code; mixed currencies → null (show USD only). */
  currencyCode: string | null;
  currencySymbol: string | null;
}

export interface OrderMoneySummary {
  revenue: OrderMoneyBlock;
  earnings: OrderMoneyBlock;
  returns: OrderMoneyBlock;
  delivered: number;
  shipped: number;
}

const MONEY_BLOCK = "count localAmount usdAmount currencyCode currencySymbol";

/** Revenue / Earnings / Returns for the cards under the status strip. */
export function fetchOrderMoneySummary(
  q: URLSearchParams,
  overrides?: {
    agentId?: string | null;
    unassigned?: boolean;
    /** The status set a clicked status TAB implies (the strip works it out). */
    statuses?: OrderStatus[] | null;
  },
): Promise<OrderMoneySummary> {
  const vars = countVars(q, overrides, true);
  return gql<{ orderMoneySummary: OrderMoneySummary }>(
    `query OrderMoneySummary(${COUNT_VARS}${excludeVar(vars.exclude)}) {
       orderMoneySummary(${COUNT_ARGS}${excludeArg(vars.exclude)}) {
         revenue { ${MONEY_BLOCK} }
         earnings { ${MONEY_BLOCK} }
         returns { ${MONEY_BLOCK} }
         delivered shipped
       }
     }`,
    vars,
    { auth: true },
  ).then((r) => r.orderMoneySummary);
}

function countVars(
  q: URLSearchParams,
  overrides?: {
    agentId?: string | null;
    unassigned?: boolean;
    statuses?: OrderStatus[] | null;
  },
  withStatus = false,
): Record<string, unknown> {
  const v = listVars(q);
  // The small status TABS never take a status filter: they ARE the status picker,
  // and narrowing them would zero every other tab you could click next. The three
  // MONEY cards do (`withStatus`): a status filter from the Filters panel, or the
  // status set of a clicked tab (`overrides.statuses`), narrows them like every
  // other filter. Clicking one of the money cards themselves sets `?cards=` too;
  // that sends neither, so the three stay comparable and clickable.
  const cardActive = !!q.get("cards");
  const statuses = withStatus
    ? overrides?.statuses?.length
      ? overrides.statuses
      : cardActive
        ? undefined
        : v.statuses
    : undefined;
  const exclude = reverseExclude(q, {
    status: !!overrides?.statuses?.length,
    agent: !!overrides?.agentId,
  });
  return {
    ...(exclude ? { exclude } : {}),
    status: withStatus && !cardActive && !statuses ? v.status : undefined,
    statuses,
    // A clicked status tab AND "Finished", exactly like the table. Otherwise
    // "Finished" as picked; under a money card it stands alone, so each of the
    // three still shows the total of the orders its click lists.
    finished:
      withStatus && !overrides?.statuses?.length ? v.finished : undefined,
    finishedOnly:
      withStatus && overrides?.statuses?.length ? v.finished : undefined,
    search: v.search,
    datePreset: v.datePreset,
    dateFrom: v.dateFrom,
    dateTo: v.dateTo,
    type: v.type,
    types: v.types,
    countryId: v.countryId,
    cityId: v.cityId,
    agentId: overrides?.agentId ?? v.agentId,
    // A view pinned to one agent (My Orders) replaces the picked "Unassigned" too.
    unassigned: overrides?.unassigned ?? (overrides?.agentId ? undefined : v.unassigned),
    merchantIds: v.merchantIds,
    agencyId: v.agencyId,
    cancelReasonId: v.cancelReasonId,
    productIds: v.productIds,
    skuIds: v.skuIds,
    traderId: v.traderId,
    callCount: v.callCount,
    payment: v.payment,
    dateField: v.dateField,
    cold: v.cold,
    skipHidden: v.skipHidden,
  };
}

export function fetchOrderStatusCounts(
  q: URLSearchParams,
  overrides?: { agentId?: string | null; unassigned?: boolean },
): Promise<Array<{ status: OrderStatus; count: number }>> {
  const vars = countVars(q, overrides);
  return gql<{ orderStatusCounts: Array<{ status: OrderStatus; count: number }> }>(
    `query OrderStatusCounts(${COUNT_VARS}${excludeVar(vars.exclude)}) {
       orderStatusCounts(${COUNT_ARGS}${excludeArg(vars.exclude)}) {
         status count
       }
     }`,
    vars,
    { auth: true },
  ).then((r) => r.orderStatusCounts);
}

export function fetchOrder(id: string): Promise<OrderDetail> {
  return gql<{ order: OrderDetail }>(
    `query Order($id: ID!) {
       order(id: $id) {
         id type status statusLabelKey dispatchStage dispatchStageLabelKey
         epoch countryId countryName qsAwb qsSubstatus shipFailMessage shipFailAt shipFailSource currencyCode currencySymbol
         merchantId merchantLabel agentId feeProfileId idPrefix idSuffix stockManaged financeManaged payment awaitingPayment
         clientName clientPhone clientPhoneCode clientPhoneE164 clientPhoneAlt
         clientEmail clientNationalAddress clientAddress clientLat clientLng
         clientNote clientId
         clientCity { id nameEn nameAr }
         clientArea { id nameEn nameAr }
         store { id label platform url }
         extra { key value }
         callAttempts noAnswerStreak cancelReason
         items {
           id skuId productId skuCode titleEn titleAr variety thumbnail
           kind qty unitCost unitPrice rateBp lineTotal canUpsell canCrossSell priceEditable upsellPrice
           primaryUnitPrice primaryMinPrice
         }
         contacts { id channel result note agentId agentLabel occurredAt createdAt }
         fees { feeKey label amount }
         estimatedFees { feeKey label amount }
         paymentOn
         money {
           primaryTotal liftTotal grandTotal primaryCostTotal liftCostTotal
           freeGiftCost deliveryFee rtoFee callcenterFee operationFee estimatedOperationFee liftFee liftFeeLines { feeKey label amount } liftSplitBp marketerPrimaryNet
           marketerLiftNet companyLiftNet payout giftOverflow feesTotal feePayerId isSettled
           finalTotal payableTotal liftPercent
           productCost primaryProfit totalProfit platformShare merchantNet
         }
         nextStatuses nextDispatchStages itemsEditable canBackToPending delayedTo
         can {
           editItems editClient editPrimaryTotal editSellPrice editFinalTotal requestFinalTotal
           advanceStatus cancelOrder backToPending resetOrder logContact
           advanceDispatch
           viewFees viewMarketerFinance viewCompanyFinance viewMerchant
         }
         createdAt confirmedAt stockAppliedAt financeSettledAt
       }
     }`,
    { id },
    { auth: true },
  ).then((r) => r.order);
}

/** One line of the order timeline — row 4 of the view page. */
export interface OrderActivityChange {
  field: string;
  before: string | null;
  after: string | null;
}

export interface OrderActivityRow {
  id: string;
  occurredAt: string;
  actorId: string | null;
  actorLabel: string | null;
  action: string;
  summary: string | null;
  /** Changed fields only, decoded server-side. Empty for most entries. */
  changes: OrderActivityChange[];
}

/**
 * The timeline. Read straight off `activity_log` by (entity_type, entity_id)
 * and NOT cached on the server: the feed's whole job is to show what just
 * happened, and it is one bounded index range.
 */
export function fetchOrderActivity(
  orderId: string,
): Promise<OrderActivityRow[]> {
  return gql<{ orderActivity: OrderActivityRow[] }>(
    `query OrderActivity($orderId: ID!) {
       orderActivity(orderId: $orderId) {
         id occurredAt actorId actorLabel action summary
         changes { field before after }
       }
     }`,
    { orderId },
    { auth: true },
  ).then((r) => r.orderActivity);
}

export interface OrderStatusFlowEntry {
  at: string;
  kind: "created" | "status" | "dispatch" | "reset";
  status: OrderStatus | null;
  fromStatus: OrderStatus | null;
  dispatchStage: DispatchStage | null;
  /** Null for the order's own merchant (never disclosed) and for system moves. */
  actorLabel: string | null;
  /** Set on a cancelled status entry only. */
  cancelReason: string | null;
}

/** Marketer-facing status flow, oldest first. Not cached server-side. */
export function fetchOrderStatusFlow(
  orderId: string,
): Promise<OrderStatusFlowEntry[]> {
  return gql<{ orderStatusFlow: OrderStatusFlowEntry[] }>(
    `query OrderStatusFlow($orderId: ID!) {
       orderStatusFlow(orderId: $orderId) {
         at kind status fromStatus dispatchStage actorLabel cancelReason
       }
     }`,
    { orderId },
    { auth: true },
  ).then((r) => r.orderStatusFlow);
}

/**
 * Prev/Next targets for the order-view pager.
 *
 * The navigable set is the caller's work queue — pending/processing orders
 * inside their scope (all orders, or just their own if they lack
 * `orders.viewAll`). Ordered by id, so the walk is deterministic and cannot
 * loop; either id is null at the end of the queue and the button disables.
 */
export interface OrderNeighbors {
  prevId: string | null;
  nextId: string | null;
}

export function fetchOrderNeighbors(
  id: string,
  cold = false,
  skipHidden = false,
): Promise<OrderNeighbors> {
  return gql<{ orderNeighbors: OrderNeighbors }>(
    `query OrderNeighbors($id: ID!, $cold: Boolean, $skipHidden: Boolean) {
       orderNeighbors(id: $id, cold: $cold, skipHidden: $skipHidden) { prevId nextId }
     }`,
    { id, cold: cold || undefined, skipHidden: skipHidden || undefined },
    { auth: true },
  ).then((r) => r.orderNeighbors);
}

export function fetchCancelReasons(): Promise<
  Array<{ id: number; content: string }>
> {
  return gql<{ orderCancelReasons: Array<{ id: number; content: string }> }>(
    `query OrderCancelReasons { orderCancelReasons { id content } }`,
    {},
    { auth: true },
  ).then((r) => r.orderCancelReasons);
}

/** One assignable operator for the Assign dialog. */
export interface OrderAgentOption {
  id: string;
  label: string;
}

/**
 * Staff who may own an order — operations roles only, cached 24h server-side.
 * Needs `orders.viewAll`; a caller without it never sees the Assign action.
 */
export function fetchOrderAgents(): Promise<OrderAgentOption[]> {
  return gql<{ orderAgents: OrderAgentOption[] }>(
    `query OrderAgents { orderAgents { id label } }`,
    {},
    { auth: true },
  ).then((r) => r.orderAgents);
}

// ─────────────────────────────────────────────────────────────────────────────
// Queue filter option lists — server-searched typeaheads (Marketer / Product /
// SKU). The catalogue is far too large to preload; each call is debounced in
// the panel and the server caches the result 5 minutes per normalised term.
// ─────────────────────────────────────────────────────────────────────────────

export interface OrderMarketerOption {
  id: string;
  label: string;
}

export function fetchOrderMarketers(
  search: string,
  limit?: number,
): Promise<OrderMarketerOption[]> {
  return gql<{ orderMarketers: OrderMarketerOption[] }>(
    `query OrderMarketers($search: String, $limit: Int) {
       orderMarketers(search: $search, limit: $limit) { id label }
     }`,
    { search: search || null, limit: limit ?? null },
    { auth: true },
  ).then((r) => r.orderMarketers);
}

export interface OrderProductFilterOption {
  productId: number;
  titleEn: string;
  titleAr: string;
  thumbnail: string | null;
}

export function searchOrderProducts(
  search: string,
): Promise<OrderProductFilterOption[]> {
  return gql<{ orderFilterProducts: OrderProductFilterOption[] }>(
    `query OrderFilterProducts($search: String) {
       orderFilterProducts(search: $search) { productId titleEn titleAr thumbnail }
     }`,
    { search: search || null },
    { auth: true },
  ).then((r) => r.orderFilterProducts);
}

export interface OrderSkuFilterOption {
  skuId: string;
  code: string;
  titleEn: string;
  titleAr: string;
  variety: string | null;
}

export function searchOrderSkus(
  search: string,
): Promise<OrderSkuFilterOption[]> {
  return gql<{ orderFilterSkus: OrderSkuFilterOption[] }>(
    `query OrderFilterSkus($search: String) {
       orderFilterSkus(search: $search) { skuId code titleEn titleAr variety }
     }`,
    { search: search || null },
    { auth: true },
  ).then((r) => r.orderFilterSkus);
}

// ─────────────────────────────────────────────────────────────────────────────
// Mutations
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Assign (or clear, with `agentId: null`) the operator on one or more orders.
 * Resolves to the number of rows actually changed.
 */
export function assignOrders(
  orderIds: string[],
  agentId: string | null,
): Promise<number> {
  return gql<{ assignOrders: number }>(
    `mutation AssignOrders($input: AssignOrdersInput!) {
       assignOrders(input: $input)
     }`,
    { input: { orderIds, agentId } },
    { auth: true },
  ).then((r) => r.assignOrders);
}

/** Hide orders from the Merchants Orders pages. Returns how many changed. */
export function bulkHideOrders(orderIds: string[]): Promise<number> {
  return gql<{ bulkHideOrders: number }>(
    `mutation BulkHideOrders($input: BulkOrderIdsInput!) {
       bulkHideOrders(input: $input)
     }`,
    { input: { orderIds } },
    { auth: true },
  ).then((r) => r.bulkHideOrders);
}

/** One "kept but hidden" child count for the Delete confirmation. */
export interface OrderDeleteLink {
  label: string;
  count: number;
}
export interface OrderDeleteBlocker {
  id: string;
  reason: string;
}
export interface OrderDeletePreview {
  /** Orders in the selection the caller may archive right now. */
  archivable: number;
  /** Orders that cannot be archived (finance settled), each with the reason. */
  blockers: OrderDeleteBlocker[];
  /** Attached records across the selection — kept, hidden with the order. */
  links: OrderDeleteLink[];
}

/**
 * What the Delete action would touch. The `order` cascade plan is childless, so
 * the generic archive preview only says "1 record" — this reports the calls,
 * lines, held stock and ledger rows the archive keeps but hides, and names the
 * settled orders it must refuse.
 */
export function fetchOrderDeletePreview(
  orderIds: string[],
): Promise<OrderDeletePreview> {
  return gql<{ orderDeletePreview: OrderDeletePreview }>(
    `query OrderDeletePreview($orderIds: [ID!]!) {
       orderDeletePreview(orderIds: $orderIds) {
         archivable
         blockers { id reason }
         links { label count }
       }
     }`,
    { orderIds },
    { auth: true },
  ).then((r) => r.orderDeletePreview);
}

/**
 * A SKU the dispatch just drew into the danger zone. NOT an error — the move
 * succeeded. `critical` is 1–15 units left, `out` is 0.
 */
export interface OrderStockWarning {
  skuId: string;
  skuCode: string;
  remaining: number;
  band: string;
}

/**
 * Advance one legal edge.
 *
 * Out of stock is an ERROR (the move is refused, and the message names every
 * short SKU). `stockWarnings` is the other half: the move WORKED and left one
 * or more SKUs nearly empty, which the caller shows beside the success.
 */
export function transitionOrder(
  orderId: string,
  to: OrderStatus,
  cancelReasonId?: number,
  /** Required by the server when `to === "delayed"` — the call-back date, `Y-m-d`. */
  delayedTo?: string,
): Promise<OrderStockWarning[]> {
  return gql<{
    transitionOrder: { ok: boolean; stockWarnings: OrderStockWarning[] };
  }>(
    `mutation TransitionOrder($input: TransitionOrderInput!) {
       transitionOrder(input: $input) {
         ok
         stockWarnings { skuId skuCode remaining band }
       }
     }`,
    {
      input: {
        orderId,
        to,
        cancelReasonId: cancelReasonId ?? null,
        delayedTo: delayedTo ?? null,
      },
    },
    { auth: true },
  ).then((r) => r.transitionOrder.stockWarnings);
}

/** One order's fate in a bulk status change. */
export interface BulkTransitionOutcome {
  orderId: string;
  /**
   * `moved` — the transition ran. `skipped` — the target is not a legal edge
   * from this order's current status/type. `failed` — legal but refused (out of
   * stock, a concurrent change); `message` says why.
   */
  kind: "moved" | "skipped" | "failed";
  message: string | null;
}

export interface BulkTransitionResult {
  moved: number;
  skipped: number;
  failed: number;
  /** Every submitted order, in submit order. */
  outcomes: BulkTransitionOutcome[];
  /** Low-stock SKUs the successful moves left behind, de-duplicated. */
  stockWarnings: OrderStockWarning[];
}

/**
 * Move up to 200 orders to ONE status.
 *
 * Each order runs the same per-order transition as the single-order page — the
 * legality check, the stock gate, fee accrual, the activity row. Orders the
 * target is not legal from come back `skipped`; the rest `moved` or `failed`.
 * Nothing is all-or-nothing.
 */
/** "Set as paid" - bulk only. Delivered Payment-on orders settle into the wallet. */
export function bulkSetOrdersPaid(orderIds: string[]): Promise<BulkTransitionResult> {
  return gql<{ bulkSetOrdersPaid: BulkTransitionResult }>(
    `mutation BulkSetOrdersPaid($input: BulkOrderIdsInput!) {
       bulkSetOrdersPaid(input: $input) {
         moved skipped failed
         outcomes { orderId kind message }
         stockWarnings { skuId skuCode remaining band }
       }
     }`,
    { input: { orderIds } },
    { auth: true },
  ).then((r) => r.bulkSetOrdersPaid);
}

/**
 * "Refund" - bulk only. A delivered, PAID order gets a negative wallet
 * transaction mirroring its payout, becomes `returned`, and its stock comes back
 * (one all-or-nothing transaction per order on the server).
 */
export function bulkRefundOrders(orderIds: string[]): Promise<BulkTransitionResult> {
  return gql<{ bulkRefundOrders: BulkTransitionResult }>(
    `mutation BulkRefundOrders($input: BulkOrderIdsInput!) {
       bulkRefundOrders(input: $input) {
         moved skipped failed
         outcomes { orderId kind message }
         stockWarnings { skuId skuCode remaining band }
       }
     }`,
    { input: { orderIds } },
    { auth: true },
  ).then((r) => r.bulkRefundOrders);
}

/** Reset up to 200 orders: stock back, money (and `payment`) reversed, status to start. */
export function bulkResetOrders(orderIds: string[]): Promise<BulkTransitionResult> {
  return gql<{ bulkResetOrders: BulkTransitionResult }>(
    `mutation BulkResetOrders($input: BulkOrderIdsInput!) {
       bulkResetOrders(input: $input) {
         moved skipped failed
         outcomes { orderId kind message }
         stockWarnings { skuId skuCode remaining band }
       }
     }`,
    { input: { orderIds } },
    { auth: true },
  ).then((r) => r.bulkResetOrders);
}

export function bulkTransitionOrders(
  orderIds: string[],
  to: OrderStatus,
  cancelReasonId?: number,
  /** Required by the server when `to === "delayed"`. Applied to every order in the batch. */
  delayedTo?: string,
): Promise<BulkTransitionResult> {
  return gql<{ bulkTransitionOrders: BulkTransitionResult }>(
    `mutation BulkTransitionOrders($input: BulkTransitionOrdersInput!) {
       bulkTransitionOrders(input: $input) {
         moved skipped failed
         outcomes { orderId kind message }
         stockWarnings { skuId skuCode remaining band }
       }
     }`,
    {
      input: {
        orderIds,
        to,
        cancelReasonId: cancelReasonId ?? null,
        delayedTo: delayedTo ?? null,
      },
    },
    { auth: true },
  ).then((r) => r.bulkTransitionOrders);
}

export function backToPending(orderId: string): Promise<void> {
  return gql<{ backToPending: boolean }>(
    `mutation BackToPending($orderId: ID!) { backToPending(orderId: $orderId) }`,
    { orderId },
    { auth: true },
  ).then(() => undefined);
}

export function resetOrder(orderId: string): Promise<void> {
  return gql<{ resetOrder: boolean }>(
    `mutation ResetOrder($orderId: ID!) { resetOrder(orderId: $orderId) }`,
    { orderId },
    { auth: true },
  ).then(() => undefined);
}

/**
 * Move a logistic order's dispatch sub-stage forward (label_created →
 * preparing → ready) while it sits in `wfd`. No stock, no money — a warehouse
 * progress marker. Recorded on `activity.v1` like every status change.
 */
export function advanceOrderDispatch(
  orderId: string,
  to: DispatchStage,
): Promise<void> {
  return gql<{ advanceOrderDispatch: boolean }>(
    `mutation AdvanceOrderDispatch($input: AdvanceOrderDispatchInput!) {
       advanceOrderDispatch(input: $input)
     }`,
    { input: { orderId, to } },
    { auth: true },
  ).then(() => undefined);
}

export function logOrderContact(input: {
  orderId: string;
  channel: ContactChannel;
  result: ContactResult;
  note?: string;
  /** ISO string. Omit for "now". */
  occurredAt?: string;
}): Promise<void> {
  return gql<{ logOrderContact: boolean }>(
    `mutation LogOrderContact($input: LogContactInput!) {
       logOrderContact(input: $input)
     }`,
    {
      input: {
        ...input,
        note: input.note || null,
        occurredAt: input.occurredAt || null,
      },
    },
    { auth: true },
  ).then(() => undefined);
}

export function updateOrderItem(
  itemId: string,
  patch: { qty?: number; unitPrice?: string },
): Promise<void> {
  return gql<{ updateOrderItem: boolean }>(
    `mutation UpdateOrderItem($input: UpdateOrderItemInput!) {
       updateOrderItem(input: $input)
     }`,
    {
      input: {
        itemId,
        qty: patch.qty ?? null,
        unitPrice: patch.unitPrice ?? null,
      },
    },
    { auth: true },
  ).then(() => undefined);
}

export function removeOrderItem(itemId: string): Promise<void> {
  return gql<{ removeOrderItem: boolean }>(
    `mutation RemoveOrderItem($itemId: ID!) { removeOrderItem(itemId: $itemId) }`,
    { itemId },
    { auth: true },
  ).then(() => undefined);
}

export function setOrderPrimaryTotal(
  orderId: string,
  total: string,
): Promise<void> {
  return gql<{ setOrderPrimaryTotal: boolean }>(
    `mutation SetOrderPrimaryTotal($input: SetPrimaryTotalInput!) {
       setOrderPrimaryTotal(input: $input)
     }`,
    { input: { orderId, total } },
    { auth: true },
  ).then(() => undefined);
}

/**
 * Add a line.
 *
 * `unitPrice` is refused by the server on primary and free-gift lines — those
 * are not priced per piece — so the caller sends it only for up/cross-sell.
 */
export function addOrderItem(input: {
  orderId: string;
  skuId: string;
  kind: OrderItemKind;
  qty: number;
  unitPrice?: string;
}): Promise<void> {
  return gql<{ addOrderItem: boolean }>(
    `mutation AddOrderItem($input: AddOrderItemInput!) {
       addOrderItem(input: $input)
     }`,
    { input: { ...input, unitPrice: input.unitPrice ?? null } },
    { auth: true },
  ).then(() => undefined);
}

export function setOrderFinalTotal(
  orderId: string,
  total: string | null,
): Promise<void> {
  return gql<{ setOrderFinalTotal: boolean }>(
    `mutation SetOrderFinalTotal($input: SetFinalTotalInput!) {
       setOrderFinalTotal(input: $input)
     }`,
    { input: { orderId, total } },
    { auth: true },
  ).then(() => undefined);
}

export interface FinalPriceRequest {
  id: string;
  orderId: string;
  status: "pending" | "approved" | "rejected";
  oldTotal: string;
  newTotal: string;
  rejectReason: string | null;
  requestedById: string;
  requestedByName: string | null;
  decidedByName: string | null;
  createdAt: string;
  decidedAt: string | null;
}

const FPR_FIELDS = `id orderId status oldTotal newTotal rejectReason requestedById requestedByName decidedByName createdAt decidedAt`;

/** Latest request of an order (page bar) or one by id (queue pop-up). */
export function fetchFinalPriceRequest(
  by: { orderId: string } | { requestId: string },
): Promise<FinalPriceRequest | null> {
  return gql<{ orderFinalPriceRequest: FinalPriceRequest | null }>(
    `query FinalPriceRequest($orderId: ID, $requestId: ID) {
       orderFinalPriceRequest(orderId: $orderId, requestId: $requestId) { ${FPR_FIELDS} }
     }`,
    { orderId: "orderId" in by ? by.orderId : null, requestId: "requestId" in by ? by.requestId : null },
    { auth: true },
  ).then((d) => d.orderFinalPriceRequest);
}

export function requestOrderFinalTotal(orderId: string, total: string): Promise<void> {
  return gql<{ requestOrderFinalTotal: boolean }>(
    `mutation RequestOrderFinalTotal($input: RequestFinalTotalInput!) {
       requestOrderFinalTotal(input: $input)
     }`,
    { input: { orderId, total } },
    { auth: true },
  ).then(() => undefined);
}

export function decideFinalPriceRequest(
  requestId: string,
  approve: boolean,
  reason?: string,
): Promise<void> {
  return gql<{ decideOrderFinalTotalRequest: boolean }>(
    `mutation DecideFinalTotalRequest($input: DecideFinalTotalRequestInput!) {
       decideOrderFinalTotalRequest(input: $input)
     }`,
    { input: { requestId, approve, reason: reason?.trim() || null } },
    { auth: true },
  ).then(() => undefined);
}

export interface UpdateClientInput {
  orderId: string;
  name: string;
  phoneCode: string;
  phone: string;
  phoneAlt?: string | null;
  email?: string | null;
  cityId?: string | null;
  areaId?: string | null;
  nationalAddress?: string | null;
  address?: string | null;
  lat?: string | null;
  lng?: string | null;
  note?: string | null;
  extra?: Array<{ key: string; value: string }>;
}

/**
 * Save the client form.
 *
 * The phone is sent AS TYPED with the picked code beside it; the server
 * normalises the pair. Concatenating them here would produce "966" +
 * "0501234567" on a pasted number and file the same customer twice — the exact
 * thing `clients.phone_e164` is unique to prevent.
 */
export function updateOrderClient(input: UpdateClientInput): Promise<void> {
  return gql<{ updateOrderClient: boolean }>(
    `mutation UpdateOrderClient($input: UpdateOrderClientInput!) {
       updateOrderClient(input: $input)
     }`,
    {
      input: {
        orderId: input.orderId,
        name: input.name,
        phoneCode: input.phoneCode,
        phone: input.phone,
        phoneAlt: input.phoneAlt || null,
        email: input.email || null,
        cityId: input.cityId || null,
        areaId: input.areaId || null,
        nationalAddress: input.nationalAddress || null,
        address: input.address || null,
        lat: input.lat || null,
        lng: input.lng || null,
        note: input.note || null,
        extra: input.extra ?? [],
      },
    },
    { auth: true },
  ).then(() => undefined);
}

// ─────────────────────────────────────────────────────────────────────────────
// The product picker
// ─────────────────────────────────────────────────────────────────────────────

export interface PickerOption {
  skuId: string;
  productId: number;
  code: string;
  titleEn: string;
  titleAr: string;
  variety: string | null;
  thumbnail: string | null;
  categoryId: number | null;
  /**
   * What this line will cost the CUSTOMER, already resolved server-side:
   * trader price +40% on a drop-shipping order, the merchant's own manual
   * number on a wholesale one. NULL for primary and free_gift, which have no
   * per-piece price at all.
   *
   * The cost basis is deliberately NOT in this payload — it is what we pay, and
   * this dialog is open in front of an agent on the phone to the customer.
   */
  offerPrice: string | null;
  /**
   * PRIMARY picker, drop-shipping only (043). Suggested per-piece selling
   * price — configured `sell_price`, else the country margin policy on
   * `cost + operation`, else `cost + operation`. NULL for other kinds, on
   * wholesale, and where the country has no fees row. The manual create form
   * multiplies this by qty to pre-fill the order COD.
   */
  primaryAutoPrice: string | null;
  /** PRIMARY picker, drop-shipping only (043). `cost + operation` — the floor. */
  primaryMinPrice: string | null;
  stock: number;
}

export interface PickerResult {
  items: PickerOption[];
  categories: Array<{ id: number; nameEn: string; nameAr: string }>;
  hasMore: boolean;
}

/**
 * What may be added to this order, for one kind.
 *
 * Scoped SERVER-SIDE to the order's country and stock pool — the client never
 * sends either, because a caller-supplied country would be a caller-supplied
 * stock pool. Every row returned is one `addOrderItem` will accept.
 */
export function fetchOrderPicker(args: {
  orderId: string;
  kind: OrderItemKind;
  /** Cross-sell only (036): the primary line's SKU — cross-sell is SKU→SKU. */
  sourceSkuId?: string | null;
  search?: string;
  categoryId?: number | null;
  limit?: number;
}): Promise<PickerResult> {
  return gql<{ orderProductPicker: PickerResult }>(
    `query OrderPicker($orderId: ID!, $kind: OrderItemKind!, $sourceSkuId: ID,
                       $search: String, $categoryId: Int, $limit: Int) {
       orderProductPicker(orderId: $orderId, kind: $kind, sourceSkuId: $sourceSkuId,
                          search: $search, categoryId: $categoryId, limit: $limit) {
         items {
           skuId productId code titleEn titleAr variety thumbnail
           categoryId offerPrice primaryAutoPrice primaryMinPrice stock
         }
         categories { id nameEn nameAr }
         hasMore
       }
     }`,
    {
      orderId: args.orderId,
      kind: args.kind,
      sourceSkuId: args.sourceSkuId ?? null,
      search: args.search || null,
      categoryId: args.categoryId ?? null,
      limit: args.limit ?? null,
    },
    { auth: true },
  ).then((r) => r.orderProductPicker);
}

// ─────────────────────────────────────────────────────────────────────────────
// Sidebar "All Orders" sub-toggler — countries with at least one live order.
// The server caches the set 30d and invalidates on order-creating writes; the
// promise is held here for the page's lifetime so every sidebar mount (desktop
// + mobile drawer) shares one request. A rejection clears it so a transient
// failure retries on the next mount instead of sticking.
// ─────────────────────────────────────────────────────────────────────────────
let orderCountriesPromise: Promise<number[]> | null = null;

export function fetchOrderCountries(): Promise<number[]> {
  if (!orderCountriesPromise) {
    orderCountriesPromise = gql<{ orderCountries: number[] }>(
      `query OrderCountries { orderCountries }`,
      {},
      { auth: true },
    )
      .then((r) => r.orderCountries)
      .catch((e) => {
        orderCountriesPromise = null;
        throw e;
      });
  }
  return orderCountriesPromise;
}
