import { gql } from "../graphql";
import type { MessageKey } from "../i18n";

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
 * THE LIST IS CURSOR-PAGINATED, NOT PAGE-NUMBERED
 * ─────────────────────────────────────────────────────────────────────────────
 * `orders` takes `after` and returns `endCursor`/`hasNext`. There is no total
 * and no page count, deliberately: a COUNT(*) over a filtered ten-million-row
 * table costs more than the page it decorates, and nobody in a call centre
 * navigates to page 4,182 — they work the top of the queue. Per-status totals
 * still exist for the tab bar (`fetchOrderStatusCounts`), served from a
 * separate 5-minute cache because they are the expensive half.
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
  | "returned";

export type OrderItemKind = "primary" | "up_sell" | "cross_sell" | "free_gift";
export type ContactChannel = "phone" | "whatsapp" | "email";
export type ContactResult = "answered" | "no_answer" | "sent";

export interface OrderRow {
  id: string;
  reference: string;
  type: OrderType;
  status: OrderStatus;
  /**
   * An i18n KEY, not a label — logistics-only orders read wfd/dip differently.
   * Typed as MessageKey so a status the dictionary has no translation for is a
   * COMPILE error here rather than a raw `status.foo` rendered at an agent.
   */
  statusLabelKey: MessageKey;
  countryId: number;
  currencyCode: string;
  merchantId: string;
  agentId: string | null;
  clientName: string;
  clientPhone: string;
  grandTotal: string;
  callAttempts: number;
  noAnswerStreak: number;
  stockManaged: boolean;
  financeManaged: boolean;
  createdAt: string;
}

export interface OrderPage {
  items: OrderRow[];
  pageInfo: { endCursor: string | null; hasNext: boolean };
}

export interface OrderItemRow {
  id: string;
  skuId: string;
  productId: number;
  kind: OrderItemKind;
  qty: number;
  unitCost: string;
  /** NULL on primary lines — their revenue is the order-level total. */
  unitPrice: string | null;
  discountBp: number;
  lineTotal: string;
}

export interface OrderContactRow {
  id: string;
  channel: ContactChannel;
  result: ContactResult;
  note: string | null;
  agentId: string | null;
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
  liftSplitBp: number;
  marketerPrimaryNet: string;
  marketerLiftNet: string;
  companyLiftNet: string;
  payout: string;
  giftOverflow: string;
  feesTotal: string | null;
  isSettled: boolean;
}

export interface OrderDetail {
  id: string;
  reference: string;
  type: OrderType;
  status: OrderStatus;
  statusLabelKey: MessageKey;
  epoch: number;
  countryId: number;
  currencyCode: string;
  merchantId: string;
  agentId: string | null;
  feeProfileId: number | null;
  stockManaged: boolean;
  financeManaged: boolean;
  clientName: string;
  clientPhone: string;
  clientPhoneAlt: string | null;
  clientEmail: string | null;
  clientCity: string | null;
  clientAddress: string | null;
  callAttempts: number;
  noAnswerStreak: number;
  cancelReason: string | null;
  items: OrderItemRow[];
  contacts: OrderContactRow[];
  fees: Array<{ feeKey: string; label: string; amount: string }>;
  money: OrderMoney;
  /**
   * Capabilities come from the SERVER. The client renders the buttons it is
   * given and never re-implements the transition table — two copies drift, and
   * the copy in the browser is the one that offers an illegal move.
   */
  nextStatuses: OrderStatus[];
  itemsEditable: boolean;
  canBackToPending: boolean;
  createdAt: string;
  confirmedAt: string | null;
  stockAppliedAt: string | null;
  financeSettledAt: string | null;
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
  return currency ? `${body} ${currency}` : body;
}

// ─────────────────────────────────────────────────────────────────────────────
// Queries
// ─────────────────────────────────────────────────────────────────────────────

const ORDER_ROW_FIELDS = `
  id reference type status statusLabelKey countryId currencyCode
  merchantId agentId clientName clientPhone grandTotal
  callAttempts noAnswerStreak stockManaged financeManaged createdAt
`;

export interface OrderListFilter {
  status?: OrderStatus | null;
  type?: OrderType | null;
  countryId?: number | null;
  phone?: string | null;
  after?: string | null;
  limit?: number;
}

export function fetchOrders(filter: OrderListFilter): Promise<OrderPage> {
  return gql<{ orders: OrderPage }>(
    `query Orders($status: OrderStatus, $type: OrderType, $countryId: Int,
                  $phone: String, $after: String, $limit: Int) {
       orders(status: $status, type: $type, countryId: $countryId,
              phone: $phone, after: $after, limit: $limit) {
         items { ${ORDER_ROW_FIELDS} }
         pageInfo { endCursor hasNext }
       }
     }`,
    {
      status: filter.status ?? null,
      type: filter.type ?? null,
      countryId: filter.countryId ?? null,
      phone: filter.phone || null,
      after: filter.after ?? null,
      limit: filter.limit ?? 25,
    },
    { auth: true },
  ).then((r) => r.orders);
}

export function fetchOrderStatusCounts(
  filter: Omit<OrderListFilter, "status" | "after">,
): Promise<Array<{ status: OrderStatus; count: number }>> {
  return gql<{ orderStatusCounts: Array<{ status: OrderStatus; count: number }> }>(
    `query OrderStatusCounts($type: OrderType, $countryId: Int, $phone: String) {
       orderStatusCounts(type: $type, countryId: $countryId, phone: $phone) {
         status count
       }
     }`,
    {
      type: filter.type ?? null,
      countryId: filter.countryId ?? null,
      phone: filter.phone || null,
    },
    { auth: true },
  ).then((r) => r.orderStatusCounts);
}

export function fetchOrder(id: string): Promise<OrderDetail> {
  return gql<{ order: OrderDetail }>(
    `query Order($id: ID!) {
       order(id: $id) {
         id reference type status statusLabelKey epoch countryId currencyCode
         merchantId agentId feeProfileId stockManaged financeManaged
         clientName clientPhone clientPhoneAlt clientEmail clientCity clientAddress
         callAttempts noAnswerStreak cancelReason
         items { id skuId productId kind qty unitCost unitPrice discountBp lineTotal }
         contacts { id channel result note agentId createdAt }
         fees { feeKey label amount }
         money {
           primaryTotal liftTotal grandTotal primaryCostTotal liftCostTotal
           freeGiftCost deliveryFee liftSplitBp marketerPrimaryNet
           marketerLiftNet companyLiftNet payout giftOverflow feesTotal isSettled
         }
         nextStatuses itemsEditable canBackToPending
         createdAt confirmedAt stockAppliedAt financeSettledAt
       }
     }`,
    { id },
    { auth: true },
  ).then((r) => r.order);
}

/** One line of the order timeline — row 4 of the view page. */
export interface OrderActivityRow {
  id: string;
  occurredAt: string;
  actorId: string | null;
  actorLabel: string | null;
  action: string;
  summary: string | null;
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
       }
     }`,
    { orderId },
    { auth: true },
  ).then((r) => r.orderActivity);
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

// ─────────────────────────────────────────────────────────────────────────────
// Mutations
// ─────────────────────────────────────────────────────────────────────────────

export function transitionOrder(
  orderId: string,
  to: OrderStatus,
  cancelReasonId?: number,
): Promise<void> {
  return gql<{ transitionOrder: boolean }>(
    `mutation TransitionOrder($input: TransitionOrderInput!) {
       transitionOrder(input: $input)
     }`,
    { input: { orderId, to, cancelReasonId: cancelReasonId ?? null } },
    { auth: true },
  ).then(() => undefined);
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

export function logOrderContact(input: {
  orderId: string;
  channel: ContactChannel;
  result: ContactResult;
  note?: string;
}): Promise<void> {
  return gql<{ logOrderContact: boolean }>(
    `mutation LogOrderContact($input: LogContactInput!) {
       logOrderContact(input: $input)
     }`,
    { input: { ...input, note: input.note || null } },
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
