import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';
import { ORDER_EXCLUDE_KEYS, type OrderExcludeKey } from './order-status';

/**
 * Orders, API surface.
 *
 * Enums are declared HERE and not imported from the generated Prisma client —
 * same rule as `finance.models.ts` and `integrations.models.ts`. The published
 * contract must not silently change shape because an introspection re-ran; the
 * service asserts the two agree on the way in.
 *
 * MONEY CROSSES THE WIRE AS `String`, NEVER `Float`. GraphQL's Float is an IEEE
 * double, and a double cannot hold 12.10 exactly. Serialising a DECIMAL(12,2)
 * through one is how a wallet page shows 1234.5600000000001 — and worse, how a
 * client that echoes the value back rounds a real balance. Every Decimal column
 * on this surface is a string, formatted for display by the client.
 */

export enum OrderTypeGql {
  drop_shipping = 'drop_shipping',
  call_center = 'call_center',
  logistic = 'logistic',
  full_operation = 'full_operation',
}
registerEnumType(OrderTypeGql, {
  name: 'OrderType',
  description:
    'Which side of the business handles the order, and therefore whether stock and finance are ours.',
});

export enum OrderStatusGql {
  pending = 'pending',
  processing = 'processing',
  no_answer = 'no_answer',
  duplicated = 'duplicated',
  cancelled = 'cancelled',
  confirmed = 'confirmed',
  wfd = 'wfd',
  dip = 'dip',
  delivered = 'delivered',
  returned = 'returned',
  /** Call-center parking state — see `delayedTo` on `TransitionOrderInput`. */
  delayed = 'delayed',
}
registerEnumType(OrderStatusGql, {
  name: 'OrderStatus',
  description:
    'Call-center phase: pending → processing → confirmed. Logistics phase: wfd → dip → delivered/returned.',
});

export enum OrderItemKindGql {
  primary = 'primary',
  up_sell = 'up_sell',
  cross_sell = 'cross_sell',
  free_gift = 'free_gift',
}
registerEnumType(OrderItemKindGql, { name: 'OrderItemKind' });

/** `orders.payment` (094) — see the column's comment in the Prisma schema. */
export enum OrderPaymentGql {
  unpaid = 'unpaid',
  paid = 'paid',
  refunded = 'refunded',
}
registerEnumType(OrderPaymentGql, {
  name: 'OrderPayment',
  description:
    'unpaid → paid (bulk "Set as paid") → refunded (bulk "Refund", which also returns the order). Only a delivered Payment-on order ever leaves unpaid.',
});

export enum OrderDispatchStageGql {
  label_created = 'label_created',
  preparing = 'preparing',
  ready = 'ready',
}
registerEnumType(OrderDispatchStageGql, {
  name: 'OrderDispatchStage',
  description:
    'A sub-label under `wfd` for `logistic` orders only. Not the status machine — it triggers no stock move and no settlement. NULL for every other type/status.',
});

export enum ContactChannelGql {
  phone = 'phone',
  whatsapp = 'whatsapp',
  email = 'email',
}
registerEnumType(ContactChannelGql, { name: 'OrderContactChannel' });

export enum ContactResultGql {
  answered = 'answered',
  no_answer = 'no_answer',
  sent = 'sent',
}
registerEnumType(ContactResultGql, {
  name: 'OrderContactResult',
  description:
    '`sent` is neither an answer nor a miss — it does not advance the queue or burn the no-answer streak.',
});

/**
 * Which timestamp the queue's date window filters on. `created` is the default
 * and the only one guaranteed index-backed at every scale; the rest ride their
 * own column (026/027/028) and are meant to be paired with another filter.
 */
export enum OrderDateFieldGql {
  created = 'created',
  updated = 'updated',
  confirmed = 'confirmed',
  assigned = 'assigned',
  delivered = 'delivered',
  cancelled = 'cancelled',
  /** Orders with at least one call (any channel) in the window. */
  calls = 'calls',
}
registerEnumType(OrderDateFieldGql, {
  name: 'OrderDateField',
  description:
    'Which order timestamp the date window applies to. Defaults to `created`.',
});

// ─────────────────────────────────────────────────────────────────────────────
// Read models
// ─────────────────────────────────────────────────────────────────────────────

/** One row of the queue. Deliberately narrow — the list must not join. */
@ObjectType('OrderListItem')
export class OrderListItemModel {
  @Field(() => ID) id!: string;
  /** The integration's / sheet's own order number; NULL for in-house orders. */
  @Field(() => String, { nullable: true }) reference!: string | null;
  @Field(() => OrderTypeGql) type!: OrderTypeGql;
  @Field(() => OrderStatusGql) status!: OrderStatusGql;
  /**
   * The i18n key the client renders, NOT a label. Logistics-only orders read
   * `wfd`/`dip` under friendlier names; that is presentation, so it stays a key
   * and never becomes a second enum or a column.
   */
  @Field() statusLabelKey!: string;
  /**
   * Dispatch sub-stage — non-null ONLY for a `logistic` order in `wfd`. Lets
   * the queue tell an untouched shipment (`label_created`) from one being
   * worked. `dispatchStageLabelKey` is its i18n key, same contract as
   * `statusLabelKey`.
   */
  @Field(() => OrderDispatchStageGql, { nullable: true })
  dispatchStage!: OrderDispatchStageGql | null;
  @Field(() => String, { nullable: true })
  dispatchStageLabelKey!: string | null;
  @Field(() => Int) countryId!: number;
  @Field() currencyCode!: string;
  /** Display glyph for `currencyCode` (`country.currency_symbol`, code as
   *  fallback) — what every money cell renders. */
  @Field() currencySymbol!: string;
  /** Soft reference to users(id); the client resolves the name via DataLoader. */
  @Field(() => ID) merchantId!: string;
  /**
   * The merchant identity, app-wide format: `#<id>` for everyone, `#<id>
   * <username>` for a `users.viewPii` holder. Built in the RESOLVER (not this
   * cached list payload) so the PII shape never rides the shared list cache —
   * same split as `OrderDetail.merchantLabel`. Nullable only as a defensive
   * fallback; effectively always present.
   */
  @Field(() => String, { nullable: true }) merchantLabel!: string | null;
  /** The order has a carrier AWB — gates the row's Tracking action. */
  @Field() hasAwb!: boolean;
  /** Latest carrier sub-status — set ONLY while the order is in DIP. */
  @Field(() => String, { nullable: true }) qsSubstatus!: string | null;
  /** Why the last WFD → DIP attempt failed — only while WFD, only for `orders.failedShipping.view`. */
  @Field(() => String, { nullable: true }) shipFailMessage!: string | null;
  @Field(() => String, { nullable: true }) shipFailAt!: string | null;
  @Field(() => String, { nullable: true }) shipFailSource!: string | null;
  @Field(() => ID, { nullable: true }) agentId!: string | null;
  @Field(() => Date, {
    nullable: true,
    description:
      'When the operator was set. NULL when unassigned or never assigned.',
  })
  assignedAt!: Date | null;
  @Field(() => Date, {
    nullable: true,
    description:
      'When the order finished for its type: call_center = confirmed/cancelled; every other type = delivered (and paid, when finance-managed) / returned. NULL while still open.',
  })
  finishedAt!: Date | null;
  @Field(() => String, {
    nullable: true,
    description:
      '119: the fee profile\'s ID prefix, shown before the id in the queue table. NULL = none.',
  })
  idPrefix!: string | null;
  @Field(() => String, {
    nullable: true,
    description:
      '120: the fee profile\'s ID suffix, shown after the id in the queue table. NULL = none.',
  })
  idSuffix!: string | null;
  @Field() clientName!: string;
  /** The NATIONAL part only — the dial prefix is `clientPhoneCode`. */
  @Field() clientPhone!: string;
  /** Dial code WITHOUT the leading '+' (e.g. "966"). Empty string when unknown. */
  @Field() clientPhoneCode!: string;
  @Field({ description: 'Decimal string. Never a Float.' }) grandTotal!: string;
  @Field({
    description:
      'What the customer pays: finalTotal when the operator overrode it, grandTotal otherwise. Decimal string.',
  })
  payableTotal!: string;
  @Field(() => ID, {
    nullable: true,
    description:
      'Id of the PENDING final-price request on this order (121), or NULL. Drives the pen icon and the heartbeat dot in the queue.',
  })
  finalRequestId!: string | null;
  @Field(() => String, {
    nullable: true,
    description:
      "Queue money badge: 'estimated' (profit before delivery), 'actual' (profit once delivered) or 'fees' (fees owed — returned, or a Payment-off fee profile). NULL = nothing to show. Cached per order in Redis.",
  })
  profitKind!: string | null;
  @Field(() => String, {
    nullable: true,
    description: 'Decimal string in the order currency; pairs with profitKind.',
  })
  profitAmount!: string | null;
  @Field(() => ID, {
    nullable: true,
    description:
      'The storefront this order came from. NULL for in-house orders.',
  })
  integrationId!: string | null;
  @Field(() => String, {
    nullable: true,
    description:
      "First (primary) line's product title, English. NULL when the order has no line yet.",
  })
  firstProductEn!: string | null;
  @Field(() => String, { nullable: true, description: 'Same, Arabic.' })
  firstProductAr!: string | null;
  @Field(() => Int) callAttempts!: number;
  @Field(() => Int) noAnswerStreak!: number;
  @Field() stockManaged!: boolean;
  @Field() financeManaged!: boolean;
  @Field(() => OrderPaymentGql, {
    description:
      '094 (was boolean `paid`): COD payment state. Only meaningful for a delivered Payment-on order — delivered + financeManaged + `unpaid` is "awaiting payment", nothing has settled.',
  })
  payment!: OrderPaymentGql;
  @Field() createdAt!: Date;
  @Field() updatedAt!: Date;
}

/**
 * The order queue is a STANDARD admin list — same `{ rows, pageInfo }` envelope
 * as Users, Products and every other section, so the frontend renders it on the
 * one shared `<DataTable>` with nothing bespoke.
 *
 * Yes, `pageInfo.total` is a COUNT(*) over the filtered set per page. That cost
 * is real and it is accepted here for the same reason `AdminListArgs` accepts
 * it everywhere: the UI wants numbered pages and a total, offset pagination is
 * bounded by `MAX_PAGE`, and the filtered count rides `idx_orders_queue`. The
 * per-status strip still has its own 5-minute cache (`orderStatusCounts`).
 */
@ObjectType('OrderPage')
export class OrderPageModel {
  @Field(() => [OrderListItemModel]) rows!: OrderListItemModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/**
 * A SKU this order's dispatch just drew into the danger zone (032).
 *
 * NOT an error — the transition SUCCEEDED. It rides back beside the success so
 * the client can show "moved to Waiting for Delivery" AND "SKU BLU-M is down to
 * 4 units" in one place, instead of the operator finding out from an alert two
 * screens away.
 */
@ObjectType('OrderStockWarning')
export class OrderStockWarningModel {
  @Field(() => ID) skuId!: string;
  @Field() skuCode!: string;
  /** Units left AFTER this order's deduction. */
  @Field(() => Int) remaining!: number;
  /** `critical` (1–15) or `out` (0) — the same bands the alert system uses. */
  @Field() band!: string;
}

/**
 * The result of a status advance.
 *
 * An object rather than the `Boolean` this used to be, because "it worked" and
 * "it worked, and you should look at this" are different answers and a boolean
 * can only carry the first. A refusal is still an exception — warnings here are
 * exclusively for things that did NOT stop the move.
 */
@ObjectType('OrderTransitionResult')
export class OrderTransitionResultModel {
  @Field() ok!: boolean;
  @Field(() => [OrderStockWarningModel])
  stockWarnings!: OrderStockWarningModel[];
}

@ObjectType('OrderStatusCount')
export class OrderStatusCountModel {
  @Field(() => OrderStatusGql) status!: OrderStatusGql;
  @Field(() => Int) count!: number;
}

@ObjectType('OrderMoneyBlock')
export class OrderMoneyBlockModel {
  @Field(() => Int) count!: number;
  @Field({ description: 'Local-currency total (two decimals).' })
  localAmount!: string;
  @Field({ description: 'The same total converted to USD (two decimals).' })
  usdAmount!: string;
  @Field(() => String, {
    nullable: true,
    description: 'Single currency across the block → its code; mixed → null.',
  })
  currencyCode!: string | null;
  @Field(() => String, { nullable: true }) currencySymbol!: string | null;
}

@ObjectType('OrderMoneySummary')
export class OrderMoneySummaryModel {
  @Field(() => OrderMoneyBlockModel) revenue!: OrderMoneyBlockModel;
  @Field(() => OrderMoneyBlockModel) earnings!: OrderMoneyBlockModel;
  @Field(() => OrderMoneyBlockModel) returns!: OrderMoneyBlockModel;
  @Field(() => Int) delivered!: number;
  @Field(() => Int, {
    description: 'Delivery-rate denominator: wfd + dip + delivered + returned.',
  })
  shipped!: number;
}

/**
 * Prev/Next targets for the order-view pager. Either is null at the end of the
 * caller's queue — the button disables, it does not wrap. Ordered by `id`, so
 * the walk is deterministic and cannot oscillate. See `OrdersService.neighbors`.
 */
@ObjectType('OrderNeighbors')
export class OrderNeighborsModel {
  @Field(() => ID, { nullable: true }) prevId!: string | null;
  @Field(() => ID, { nullable: true }) nextId!: string | null;
}

/**
 * BULK STATUS CHANGE — one chosen target, applied to a selection.
 *
 * Each order runs the SAME per-order transition as the single-order page: the
 * legality check (`canTransition(type, from, to)`), the stock gate on the way
 * into `wfd`, fee accrual at the billing points, the activity row, the
 * notifications, the cache invalidation. Nothing is short-circuited — a bulk
 * move of 60 orders to `wfd` deducts 60 baskets of stock exactly as 60 clicks
 * would.
 *
 * PARTIAL SUCCESS IS THE CONTRACT. An order the target is not legal from is
 * `skipped` (reported, not an error); an order that fails the stock gate or
 * loses a concurrency race is `failed` with the reason; the rest are `moved`.
 * One bad order never rolls back its neighbours — there is no outer
 * transaction, only one per order.
 */
export enum BulkTransitionResultKindGql {
  moved = 'moved',
  skipped = 'skipped',
  failed = 'failed',
}
registerEnumType(BulkTransitionResultKindGql, {
  name: 'BulkTransitionResultKind',
  description:
    '`moved` — the transition ran. `skipped` — the target is not a legal edge from this order’s current status/type. `failed` — it was legal but the move was refused (out of stock, a concurrent change, …); `message` carries why.',
});

@ObjectType('BulkTransitionOutcome')
export class BulkTransitionOutcomeModel {
  @Field(() => ID) orderId!: string;
  @Field(() => BulkTransitionResultKindGql)
  kind!: BulkTransitionResultKindGql;
  @Field(() => String, {
    nullable: true,
    description:
      'Why it was skipped or failed. NULL on `moved`. Never an internal detail — the same user-safe sentence the single-order page would show.',
  })
  message!: string | null;
}

@ObjectType('BulkTransitionResult')
export class BulkTransitionResultModel {
  @Field(() => Int) moved!: number;
  @Field(() => Int) skipped!: number;
  @Field(() => Int) failed!: number;
  @Field(() => [BulkTransitionOutcomeModel], {
    description: 'Every order in the selection, in the order it was submitted.',
  })
  outcomes!: BulkTransitionOutcomeModel[];
  @Field(() => [OrderStockWarningModel], {
    description:
      'Low-stock SKUs the successful moves left behind, de-duplicated across the batch. Not errors — the moves worked.',
  })
  stockWarnings!: OrderStockWarningModel[];
}

@ObjectType('OrderItem')
export class OrderItemModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) skuId!: string;
  @Field(() => Int) productId!: number;
  /** The human SKU code — what goes in the pill, not the numeric id. */
  @Field() skuCode!: string;
  @Field() titleEn!: string;
  @Field() titleAr!: string;
  @Field(() => String, { nullable: true }) variety!: string | null;
  @Field(() => String, { nullable: true }) thumbnail!: string | null;
  @Field(() => OrderItemKindGql) kind!: OrderItemKindGql;
  @Field(() => Int) qty!: number;
  @Field() unitCost!: string;
  @Field(() => String, {
    nullable: true,
    description:
      'NULL on primary lines — their revenue is the order-level primaryTotal, not a per-line price.',
  })
  unitPrice!: string | null;
  @Field(() => Int, {
    description:
      'Basis points of MARKUP over unitCost that produced unitPrice. HISTORICAL ONLY since 035: nothing derives a price by percentage any more (the drop-shipping +40% became flat per-country amounts), so every line written since is 0 — set outright. A non-zero value on an old line means it was priced by the retired rule.',
  })
  rateBp!: number;
  @Field({
    description:
      'May an operator type a price over this line? TRUE only on a priced line of a DROP-SHIPPING order, where the stock is ours and the margin is ours to give away — and even then never below the country floor, which the server enforces. FALSE on every Services line: the merchant owns the stock and therefore owns the number, so repricing it here would be the platform discounting goods it does not own.',
  })
  priceEditable!: boolean;
  @Field() lineTotal!: string;
  @Field({
    description:
      'May this PRIMARY line still offer an up-sell? True only when a price actually resolves for this SKU — a stored one, or (drop-shipping only) the country auto-uplift. Since 035 this can be FALSE on drop-shipping too, where the price stopped being derived and became configuration that can be absent. Always false on non-primary lines.',
  })
  canUpsell!: boolean;
  @Field({
    description:
      'May this PRIMARY line still offer a cross-sell? True when the product has at least one active cross-sell link in THIS order’s merchant scope — and, on wholesale, at least one of those targets is priced by this merchant. Always false on non-primary lines.',
  })
  canCrossSell!: boolean;
  @Field(() => String, {
    nullable: true,
    description:
      "The price the server would use for an up-sell of this PRIMARY line's SKU — the stored platform price, else the drop-shipping country auto-uplift. The add-up-sell dialog pre-fills its editable Unit price box with this. NULL when nothing resolves (the Up-sell button is hidden then) and on non-primary lines.",
  })
  upsellPrice!: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'DISPLAY ONLY (043). The per-piece primary price to show in the line table so it agrees with the COD in the totals: `primaryTotal ÷ qty`, one decimal. Populated ONLY when the order has exactly one primary product line — with more than one there is no honest way to split one COD, so it stays NULL. Always NULL on non-primary lines. Never settles anything; `primaryTotal` remains the order-level number.',
  })
  primaryUnitPrice!: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'The per-piece floor for this PRIMARY line — `product cost + operation` (043), the same number the picker seed and the line-edit price field are checked against. Populated ONLY alongside `primaryUnitPrice` (single primary product line, drop-shipping) and NULL everywhere else. Advisory for the UI; the server re-checks `primaryTotal >= floor * qty` on write.',
  })
  primaryMinPrice!: string | null;
}

@ObjectType('OrderContact')
export class OrderContactModel {
  @Field(() => ID) id!: string;
  @Field(() => ContactChannelGql) channel!: ContactChannelGql;
  @Field(() => ContactResultGql) result!: ContactResultGql;
  @Field(() => String, { nullable: true }) note!: string | null;
  @Field(() => ID, { nullable: true }) agentId!: string | null;
  @Field(() => String, { nullable: true }) agentLabel!: string | null;
  @Field({
    description:
      'When the CALL happened. Not createdAt — an agent logs the morning’s call after lunch, and the customer’s clock is the one that orders the card stack.',
  })
  occurredAt!: Date;
  @Field() createdAt!: Date;
}

@ObjectType('OrderFee')
export class OrderFeeModel {
  @Field() feeKey!: string;
  @Field() label!: string;
  @Field() amount!: string;
}

/**
 * The money panel.
 *
 * `projected` is computed PER REQUEST and never stored: before the billing
 * point nothing has moved, and a stored projection reads as money the marketer
 * is owed. `settled` is non-null only once the ledger actually has rows.
 */
@ObjectType('OrderMoney')
export class OrderMoneyModel {
  @Field() primaryTotal!: string;
  @Field() liftTotal!: string;
  @Field() grandTotal!: string;
  @Field() primaryCostTotal!: string;
  @Field() liftCostTotal!: string;
  @Field() freeGiftCost!: string;
  @Field() deliveryFee!: string;
  @Field({
    description:
      'Return-to-origin fee. Non-zero only on a RETURNED drop-shipping order; 0.00 otherwise. Mutually exclusive with deliveryFee.',
  })
  rtoFee!: string;
  @Field({
    description:
      'Call-center operation fee. Non-zero only on a DELIVERED drop-shipping order; 0.00 otherwise (a returned order charges RTO instead, a non-drop order itemises profile fees). Rides alongside deliveryFee — both apply to a delivered order.',
  })
  callcenterFee!: string;
  @Field({
    description:
      'The drop-shipping Operation line in force given status: deliveryFee + callcenterFee once delivered, rtoFee once returned, "0.00" before either. Non-drop orders itemise `fees` instead and ignore this.',
  })
  operationFee!: string;
  @Field(() => String, {
    nullable: true,
    description:
      'Drop-shipping only. The live country/product delivery + call-center rate — READ-ONLY, never settled or written anywhere — shown as the Operation estimate before the order reaches its billing point (delivered/returned). Same figure `operationFee` will snapshot once delivered. Null for non-drop orders.',
  })
  estimatedOperationFee!: string | null;
  @Field(() => Int) liftSplitBp!: number;

  @Field({
    description:
      'Projected. May be negative — a loss is reported, not clamped.',
  })
  marketerPrimaryNet!: string;
  @Field({
    description:
      'Projected. Floored at zero; the original profit is untouchable.',
  })
  marketerLiftNet!: string;
  @Field() companyLiftNet!: string;
  @Field() payout!: string;
  @Field({
    description:
      'Free-gift cost the marketer’s lift could not cover, absorbed by the company. Non-zero means someone gave away more than the up/cross-sell profit justified.',
  })
  giftOverflow!: string;

  @Field(() => String, { nullable: true }) feesTotal!: string | null;
  @Field(() => ID, {
    nullable: true,
    description:
      '130: the AGENCY that is charged the fees of this order (Billing on agency), or null = the merchant. When set, the merchant-facing figures (payout, profit, net) carry NO operation fees; feesTotal / deliveryFee / callcenterFee / rtoFee stay the TRUE fees for staff and the agency.',
  })
  feePayerId!: string | null;
  @Field({ description: 'True once money has actually moved in the ledger.' })
  isSettled!: boolean;

  @Field(() => String, {
    nullable: true,
    description:
      'Operator override of what the customer pays at the door. NULL = no override. Takes NO part in settlement.',
  })
  finalTotal!: string | null;
  @Field({
    description:
      'What to collect: finalTotal when set, grandTotal otherwise. The number the driver is told.',
  })
  payableTotal!: string;

  /** Revenue the operation added on top of what the marketer sold. */
  @Field({
    description: 'liftTotal as a percentage of primaryTotal, one decimal.',
  })
  liftPercent!: string;

  // ── Finance-card display figures (composed server-side, §6) ────────────────
  // The card renders these directly rather than re-deriving margin from raw
  // settlement internals on the client.

  @Field({
    description:
      'Drop-shipping only. Σ(unitCost × qty) over every line kind — the whole basket that left the shelf. "0.00" on non-drop orders, which do not show this line.',
  })
  productCost!: string;
  @Field({
    description: 'Projected marketerPrimaryNet — the "Primary Profit" line.',
  })
  primaryProfit!: string;
  @Field({
    description:
      'Projected payout (primary + marketer lift) — the "Total Profit" line.',
  })
  totalProfit!: string;
  @Field({
    description:
      "Projected companyLiftNet — the platform's share of the extra profit. Shown only when > 0, drop-shipping only.",
  })
  platformShare!: string;
  @Field({
    description:
      'Drop-shipping only. The per-unit up-sell / cross-sell fee from the dropshipping fee profile: accrued rows once billed, the projected rate × units before. "0.00" when none.',
  })
  liftFee!: string;
  @Field(() => [OrderFeeModel], {
    description:
      'The lines behind `liftFee`, each labelled with its per-item rate. Drop-shipping only.',
  })
  liftFeeLines!: OrderFeeModel[];
  @Field({
    description:
      'Non-drop-shipping "Profit" line: payableTotal − feesTotal, i.e. the order value net of every profile fee owed. "0.00" of interest only to non-drop orders.',
  })
  merchantNet!: string;
}

/** A city or an area on the order, resolved for display. */
@ObjectType('OrderPlace')
export class OrderPlaceModel {
  @Field(() => ID) id!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
}

/**
 * The storefront that sent this lead.
 *
 * `url` is resolved from whichever platform table actually holds it, because a
 * denormalized url column on `orders` would be a snapshot that goes stale the
 * day a merchant moves domain — and the link would then send support to a
 * dead site.
 */
@ObjectType('OrderStore')
export class OrderStoreModel {
  @Field(() => ID) id!: string;
  @Field() label!: string;
  @Field() platform!: string;
  @Field(() => String, { nullable: true }) url!: string | null;
}

/** One key/value pair out of the order's `extra_json`. */
@ObjectType('OrderExtra')
export class OrderExtraModel {
  @Field() key!: string;
  @Field() value!: string;
}

/**
 * What THIS caller may do to THIS order.
 *
 * Every flag is computed server-side from the permission set AND the state
 * machine, and the client renders exactly what it is handed. Two reasons it is
 * one object rather than the client asking `hasPermission('orders.reset')`
 * itself:
 *
 *   1. The answer is not the permission alone — `canEditItems` is the grant AND
 *      the status. A client combining those re-implements the state machine.
 *   2. The finance flags are SEPARATE grants on purpose. A call-center lead
 *      may see the delivery fee and must not see the marketer's payout; an
 *      accountant sees both. Folding them into one `orders.finance.view` is
 *      how a merchant's margin ends up on an agent's screen.
 */
@ObjectType('OrderCapabilities')
export class OrderCapabilitiesModel {
  @Field() editItems!: boolean;
  @Field() editClient!: boolean;
  @Field() editPrimaryTotal!: boolean;
  /** `orders.sellPrice.edit` (low-risk; may be granted to agents) + open order. */
  @Field() editSellPrice!: boolean;
  @Field() editFinalTotal!: boolean;
  @Field({
    description:
      '`orders.finalTotal.request` and NOT `finalTotal.edit`: may file a final-price change for review ("Send to Review").',
  })
  requestFinalTotal!: boolean;
  @Field() advanceStatus!: boolean;
  @Field() cancelOrder!: boolean;
  @Field() backToPending!: boolean;
  @Field() resetOrder!: boolean;
  @Field() logContact!: boolean;
  /**
   * May move the dispatch sub-stage forward — `orders.dispatch.advance` AND
   * there is a next stage (i.e. a logistic order in `wfd`, not already at
   * `ready`).
   */
  @Field() advanceDispatch!: boolean;

  /** Delivery fee and the fee accruals — the operation's own costs. */
  @Field() viewFees!: boolean;
  /** The marketer's payout lines. His money, not everyone's business. */
  @Field() viewMarketerFinance!: boolean;
  /** The company's cut of the lift. */
  @Field() viewCompanyFinance!: boolean;

  /**
   * LEGACY. Once gated the merchant chip; the chip is now always shown
   * (`merchantLabel` = `#<id>` for everyone, `#<id> <username>` with
   * `users.viewPii`), so nothing consumes this. Still emitted for wire
   * compatibility and tracks `orders.viewAll`.
   */
  @Field() viewMerchant!: boolean;
}

@ObjectType('OrderDetail')
export class OrderDetailModel {
  @Field(() => ID) id!: string;
  @Field(() => OrderTypeGql) type!: OrderTypeGql;
  @Field(() => OrderStatusGql) status!: OrderStatusGql;
  @Field() statusLabelKey!: string;
  /** Dispatch sub-stage — logistic + wfd only, null everywhere else. */
  @Field(() => OrderDispatchStageGql, { nullable: true })
  dispatchStage!: OrderDispatchStageGql | null;
  @Field(() => String, { nullable: true })
  dispatchStageLabelKey!: string | null;
  @Field(() => Int) epoch!: number;
  @Field(() => Int) countryId!: number;
  @Field() currencyCode!: string;
  /** Display glyph for `currencyCode` (`country.currency_symbol`, code as
   *  fallback) — what every money cell renders. */
  @Field() currencySymbol!: string;
  @Field(() => String, { nullable: true }) countryName!: string | null;
  /** The carrier AWB, when the order has one — drives the Tracking button. */
  @Field(() => String, { nullable: true }) qsAwb!: string | null;
  /** Latest carrier sub-status — set ONLY while the order is in DIP. */
  @Field(() => String, { nullable: true }) qsSubstatus!: string | null;
  /** Why the last WFD → DIP attempt failed — only while WFD, only for `orders.failedShipping.view`. */
  @Field(() => String, { nullable: true }) shipFailMessage!: string | null;
  @Field(() => String, { nullable: true }) shipFailAt!: string | null;
  @Field(() => String, { nullable: true }) shipFailSource!: string | null;
  @Field(() => ID) merchantId!: string;
  @Field(() => String, {
    nullable: true,
    description:
      "The merchant identity, app-wide format: `#<id>` for every caller, `#<id> <username>` for a `users.viewPii` holder. The `<username>` half is resolved from `users` on a 24h identity-tier cache. Effectively never null now (the `#<id>` form always resolves); the nullable type is a defensive fallback.",
  })
  merchantLabel!: string | null;
  @Field(() => ID, { nullable: true }) agentId!: string | null;
  @Field(() => Int, { nullable: true }) feeProfileId!: number | null;
  @Field(() => String, {
    nullable: true,
    description:
      '119: the fee profile\'s ID prefix, shown before the id in the quick-view pop-up. NULL = none.',
  })
  idPrefix!: string | null;
  @Field(() => String, {
    nullable: true,
    description:
      '120: the fee profile\'s ID suffix, shown after the id in the quick-view pop-up. NULL = none.',
  })
  idSuffix!: string | null;

  @Field() stockManaged!: boolean;
  @Field() financeManaged!: boolean;
  @Field(() => OrderPaymentGql, {
    description: '094: COD payment state (see OrderRow.payment).',
  })
  payment!: OrderPaymentGql;
  @Field({
    description:
      'Delivered, Payment ON, still `unpaid`: the money figures shown are an estimate and the wallet has not moved.',
  })
  awaitingPayment!: boolean;

  @Field() clientName!: string;
  @Field({
    description: 'The NATIONAL part only. The prefix is clientPhoneCode.',
  })
  clientPhone!: string;
  @Field() clientPhoneCode!: string;
  @Field({
    description: 'Canonical digits, code + national. The identity we match on.',
  })
  clientPhoneE164!: string;
  @Field(() => String, { nullable: true }) clientPhoneAlt!: string | null;
  @Field(() => String, { nullable: true }) clientEmail!: string | null;
  @Field(() => OrderPlaceModel, { nullable: true })
  clientCity!: OrderPlaceModel | null;
  @Field(() => OrderPlaceModel, { nullable: true })
  clientArea!: OrderPlaceModel | null;
  @Field(() => String, { nullable: true }) clientNationalAddress!:
    string | null;
  @Field(() => String, { nullable: true }) clientAddress!: string | null;
  @Field(() => String, {
    nullable: true,
    description: 'Decimal string. Never a Float.',
  })
  clientLat!: string | null;
  @Field(() => String, { nullable: true }) clientLng!: string | null;
  @Field(() => String, { nullable: true }) clientNote!: string | null;
  @Field(() => ID, {
    nullable: true,
    description: 'The customer record this order was matched to.',
  })
  clientId!: string | null;

  @Field(() => OrderStoreModel, {
    nullable: true,
    description: 'NULL when created in-house.',
  })
  store!: OrderStoreModel | null;
  @Field(() => [OrderExtraModel], {
    description: 'Free-form pairs the source sent. Usually empty.',
  })
  extra!: OrderExtraModel[];

  @Field(() => Int) callAttempts!: number;
  @Field(() => Int) noAnswerStreak!: number;
  @Field(() => String, { nullable: true }) cancelReason!: string | null;

  @Field(() => [OrderItemModel]) items!: OrderItemModel[];
  @Field(() => [OrderContactModel]) contacts!: OrderContactModel[];
  @Field(() => [OrderFeeModel]) fees!: OrderFeeModel[];
  @Field(() => [OrderFeeModel], {
    description:
      'Fee-profile orders not yet delivered/returned/cancelled: every fee delivery WILL charge (already-accrued ones at their real amount). Empty otherwise. Same projection as the queue badge.',
  })
  estimatedFees!: OrderFeeModel[];
  @Field({
    description:
      "The fee profile's CURRENT Payment flag (the order's own snapshot can be stale). true for drop-shipping.",
  })
  paymentOn!: boolean;
  @Field(() => OrderMoneyModel) money!: OrderMoneyModel;

  /**
   * Capabilities, DERIVED SERVER-SIDE. The client renders the buttons it is
   * given and never re-implements the state machine — two copies of a
   * transition table drift, and the copy in the browser is the one that offers
   * an illegal move.
   */
  @Field(() => [OrderStatusGql]) nextStatuses!: OrderStatusGql[];
  /**
   * Dispatch stages still reachable from here — the sub-ladder inside `wfd`,
   * for logistic orders. Empty for every other type/status. Same "derive
   * server-side, the client only renders" contract as `nextStatuses`.
   */
  @Field(() => [OrderDispatchStageGql])
  nextDispatchStages!: OrderDispatchStageGql[];
  @Field({
    description:
      'The client section is open only in pending/processing/no_answer/delayed. Products and prices follow `can`.',
  })
  itemsEditable!: boolean;
  @Field() canBackToPending!: boolean;
  @Field(() => OrderCapabilitiesModel, {
    description:
      'What THIS caller may do. Permissions × state machine, resolved server-side.',
  })
  can!: OrderCapabilitiesModel;

  @Field() createdAt!: Date;
  @Field(() => Date, { nullable: true }) confirmedAt!: Date | null;
  @Field(() => Date, { nullable: true }) stockAppliedAt!: Date | null;
  @Field(() => Date, { nullable: true }) financeSettledAt!: Date | null;
  /** The call-back date, set only while `status = delayed`. Date-only. */
  @Field(() => Date, { nullable: true }) delayedTo!: Date | null;
}

/** One line of the order timeline. Read straight off `activity_log`. */
@ObjectType('OrderActivity')
export class OrderActivityModel {
  @Field(() => ID) id!: string;
  @Field() occurredAt!: Date;
  @Field(() => ID, { nullable: true }) actorId!: string | null;
  @Field(() => String, { nullable: true }) actorLabel!: string | null;
  @Field() action!: string;
  @Field(() => String, { nullable: true }) summary!: string | null;
  @Field(() => [OrderActivityChangeModel], {
    description:
      'Changed fields only, before → after. Empty for actions that changed nothing structural.',
  })
  changes!: OrderActivityChangeModel[];
}

/**
 * One field that moved, decoded from `activity_log.diff_json`.
 *
 * Decoded HERE rather than shipped as a raw JSON string, so the timeline never
 * has to parse untrusted text in the browser and every consumer of the feed —
 * the order page, a future audit screen, an export — reads the same shape.
 */
@ObjectType('OrderActivityChange')
export class OrderActivityChangeModel {
  @Field() field!: string;
  @Field(() => String, { nullable: true }) before!: string | null;
  @Field(() => String, { nullable: true }) after!: string | null;
}

/**
 * One movement on the order's status flow — the marketer-facing history.
 *
 * Codes, not labels: the client owns the vocabulary (`statusFlow.*` keys), the
 * same contract as `statusLabelKey`. `kind` says which of the other fields is
 * meaningful.
 */
@ObjectType('OrderStatusFlowEntry')
export class OrderStatusFlowEntryModel {
  @Field() at!: Date;
  @Field({
    description: "'created' | 'status' | 'dispatch' | 'reset'",
  })
  kind!: string;
  @Field(() => String, {
    nullable: true,
    description: 'Status entered (status/reset) — null for created/dispatch.',
  })
  status!: string | null;
  @Field(() => String, {
    nullable: true,
    description: 'Status left — set on reset only.',
  })
  fromStatus!: string | null;
  @Field(() => String, {
    nullable: true,
    description: 'Dispatch sub-stage entered — set on dispatch only.',
  })
  dispatchStage!: string | null;
  @Field(() => String, {
    nullable: true,
    description:
      'Who did it. Null for the order’s own merchant (never disclosed to them) and for system moves.',
  })
  actorLabel!: string | null;
  @Field(() => String, {
    nullable: true,
    description: 'Why the order was cancelled — set on a cancelled status entry only.',
  })
  cancelReason!: string | null;
}

@ObjectType('CancelReason')
export class CancelReasonModel {
  @Field(() => Int) id!: number;
  @Field() content!: string;
}

@ObjectType('ProductOption')
export class ProductOptionModel {
  @Field(() => Int) productId!: number;
  @Field() title!: string;
  @Field() slug!: string;
}

/**
 * One row of the product picker.
 *
 * SKU-level, not product-level: an order line references a SKU, and a picker
 * that returns products would force the agent to pick a variant in a second
 * step — or worse, let the client guess one.
 */
@ObjectType('OrderPickerOption')
export class OrderPickerOptionModel {
  @Field(() => ID) skuId!: string;
  @Field(() => Int) productId!: number;
  @Field() code!: string;
  @Field() titleEn!: string;
  @Field() titleAr!: string;
  @Field(() => String, { nullable: true }) variety!: string | null;
  @Field(() => String, { nullable: true }) thumbnail!: string | null;
  @Field(() => Int, { nullable: true }) categoryId!: number | null;
  @Field(() => String, {
    nullable: true,
    description:
      'Decimal string — what this line will cost the CUSTOMER, already resolved: trader price +40% on a drop-shipping order, the merchant’s own manual number on a wholesale one. NULL for primary and free_gift, which have no per-piece price. The cost basis is deliberately absent from this payload: it is what we pay, and this dialog is open in front of an agent who is on the phone to the customer.',
  })
  offerPrice!: string | null;
  @Field(() => String, {
    nullable: true,
    description:
      'PRIMARY picker, drop-shipping only (043). Suggested per-piece selling price: configured `sell_price`, else `primary_margin` on `cost + operation`, else `cost + operation`. NULL for other kinds, on wholesale, and where the country has no `country_fees` row. The manual order form multiplies this by qty to pre-fill the order COD.',
  })
  primaryAutoPrice!: string | null;
  @Field(() => String, {
    nullable: true,
    description: 'PRIMARY picker, drop-shipping only (043). `cost + operation` — the floor the pre-filled COD may not go below.',
  })
  primaryMinPrice!: string | null;
  @Field(() => Int) stock!: number;
}

@ObjectType('OrderPickerCategory')
export class OrderPickerCategoryModel {
  @Field(() => Int) id!: number;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
}

@ObjectType('OrderPickerResult')
export class OrderPickerResultModel {
  @Field(() => [OrderPickerOptionModel]) items!: OrderPickerOptionModel[];
  @Field(() => [OrderPickerCategoryModel], {
    description: 'Only categories that actually have a product in this scope.',
  })
  categories!: OrderPickerCategoryModel[];
  @Field({
    description: 'The scope had more rows than the limit — refine the search.',
  })
  hasMore!: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Args / inputs
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The queue's list args = the shared `AdminListArgs` (page / perPage / search /
 * sort / dir / date window) plus the order-specific filters below. Same
 * contract as every other admin list; the frontend serialises `<DataTable>`
 * state straight into it.
 *
 * `search` spans the order id and the client name, and — when it is digits —
 * a prefix match on the stored national phone (see `OrdersService`).
 */
@ArgsType()
export class OrderListArgs extends AdminListArgs {
  @Field(() => OrderStatusGql, { nullable: true })
  @IsOptional()
  @IsEnum(OrderStatusGql)
  status?: OrderStatusGql;

  /**
   * Multi-status filter — the coarse sidebar views (Processing = processing +
   * no_answer, Shipping = wfd + dip). Takes precedence over `status` when both
   * arrive. Bounded at the number of statuses that exist so a caller cannot
   * turn it into an unindexed `IN (...)` of arbitrary length.
   */
  @Field(() => [OrderStatusGql], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsEnum(OrderStatusGql, { each: true })
  statuses?: OrderStatusGql[];

  @Field(() => Boolean, {
    nullable: true,
    description:
      'true = orders finished for their type (the check mark, `finishedAt`), false = the ones that are not. Not a status: together with `statuses` it adds to them.',
  })
  @IsOptional()
  @IsBoolean()
  finished?: boolean;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'Same check mark and true / false as `finished`, but it NARROWS: with `statuses`, both must be true. Sent when a status card is selected.',
  })
  @IsOptional()
  @IsBoolean()
  finishedOnly?: boolean;

  @Field(() => OrderTypeGql, { nullable: true })
  @IsOptional()
  @IsEnum(OrderTypeGql)
  type?: OrderTypeGql;

  /** Several service types at once (the "Services" group). Unioned with `type`. */
  @Field(() => [OrderTypeGql], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsEnum(OrderTypeGql, { each: true })
  types?: OrderTypeGql[];

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @IsPositive()
  countryId?: number;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;

  /**
   * Match orders of ANY of these merchants. Unioned with `merchantId` (kept for
   * existing callers). Bounded so it stays a short `IN (...)` on idx_orders_merchant.
   */
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsNumberString({}, { each: true })
  merchantIds?: string[];

  /**
   * STAFF filter (agency): only this agency's numbers = its merchants + itself.
   * Resolved server-side to a merchant set; ignored for non-staff callers.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,18}$/)
  agencyId?: string;

  @Field(() => ID, {
    nullable: true,
    description:
      'Assigned operator. The "My Orders" view pins this to the caller.',
  })
  @IsOptional()
  @IsNumberString()
  agentId?: string;

  /**
   * "Unassigned" sidebar view — orders with no operator (`agent_id IS NULL`).
   * A dedicated flag rather than a magic `agentId` value: `agent_id` is a
   * numeric FK with no sentinel, and `IS NULL` is a different index probe on
   * `idx_orders_agent` than an equality. Wins over `agentId` when both arrive.
   */
  @Field(() => Boolean, {
    nullable: true,
    description:
      'Only orders with no assigned operator. Takes precedence over agentId.',
  })
  @IsOptional()
  @IsBoolean()
  unassigned?: boolean;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'Only WFD orders whose latest WFD → DIP attempt failed. Needs orders.failedShipping.view.',
  })
  @IsOptional()
  @IsBoolean()
  failedShipping?: boolean;

  /**
   * Which timestamp the shared date window (datePreset / dateFrom / dateTo)
   * filters on. Absent ⇒ `created`.
   */
  @Field(() => OrderDateFieldGql, { nullable: true })
  @IsOptional()
  @IsEnum(OrderDateFieldGql)
  dateField?: OrderDateFieldGql;

  /**
   * Client city — `orders.client_city_id`. The frontend only offers this once a
   * country is chosen (cities are country-scoped), but the server does not
   * require the pair.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  cityId?: string;

  @Field(() => Int, { nullable: true, description: 'Cancellation reason id.' })
  @IsOptional()
  @IsInt()
  @IsPositive()
  cancelReasonId?: number;

  /**
   * Match orders whose lines include ANY of these products. Bounded so it can
   * never become an unindexed `IN (...)` of arbitrary length; each id rides
   * `idx_items_product`.
   */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  productIds?: number[];

  /**
   * STAFF filter: orders holding a line of this trader (the rule the trader
   * wallet pays by). Needs `traders.view`.
   */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @IsPositive()
  traderId?: number;

  /** Match orders whose lines include ANY of these SKUs. Rides `idx_items_sku`. */
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsNumberString({}, { each: true })
  skuIds?: string[];

  /**
   * Call-count bucket: `"0"`..`"8"` is an exact `call_attempts`, `"9plus"` is
   * nine or more. A string, not an Int, so "0" is a real filter and not
   * "unset".
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(/^([0-8]|9plus)$/)
  callCount?: string;

  /**
   * COD payment state (080, three-way since 094): `unpaid` = delivered, Payment
   * ON, cash not yet confirmed; `paid` = set as paid; `refunded` = refunded (and
   * so returned). A string so the filter stays extensible; anything else is
   * rejected.
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(/^(paid|unpaid|refunded)$/)
  payment?: string;

  /**
   * Cold Orders: `true` = only the company's own ("YallahSell Merchants")
   * accounts' orders; absent/false = the normal queue, which ALWAYS leaves
   * them out. Honoured for `orders.viewAll` callers only — for anyone else it
   * is ignored, and an in-house account itself sees an ordinary merchant view.
   */
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  cold?: boolean;

  @Field(() => Boolean, {
    nullable: true,
    description: 'Leave out hidden orders. Only the Merchants Orders pages send it.',
  })
  @IsOptional()
  @IsBoolean()
  skipHidden?: boolean;

  /** Filters (by name) that exclude what they match instead of selecting it. */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ORDER_EXCLUDE_KEYS.length)
  @IsIn(ORDER_EXCLUDE_KEYS, { each: true })
  exclude?: OrderExcludeKey[];
}

/**
 * The queue's list args plus the export-only column picker. A subclass, not a
 * loose `@Args('columns')` beside `@Args() OrderListArgs`: the validation pipe
 * whitelists against the args class, so an argument outside it is rejected
 * ("property columns should not exist").
 */
@ArgsType()
export class OrderExportArgs extends OrderListArgs {
  @Field(() => [String], {
    nullable: true,
    description:
      'Column keys to include. Omitted/empty => every column. Unknown keys are ignored; order is always the canonical sheet order.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(64)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  columns?: string[];
}

@InputType()
export class TransitionOrderInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => OrderStatusGql) @IsEnum(OrderStatusGql) to!: OrderStatusGql;
  @Field(() => Int, {
    nullable: true,
    description: 'Required when moving to cancelled — ck_orders_cancel_reason.',
  })
  @IsOptional()
  @IsInt()
  cancelReasonId?: number;

  @Field(() => Date, {
    nullable: true,
    description:
      'Required when moving to delayed — the call-back date. Date-only, ' +
      'ignored/cleared for every other target status.',
  })
  @IsOptional()
  delayedTo?: Date;
}

@InputType()
export class AdvanceOrderDispatchInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => OrderDispatchStageGql)
  @IsEnum(OrderDispatchStageGql)
  to!: OrderDispatchStageGql;
}

@InputType()
export class LogContactInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => ContactChannelGql)
  @IsEnum(ContactChannelGql)
  channel!: ContactChannelGql;
  @Field(() => ContactResultGql)
  @IsEnum(ContactResultGql)
  result!: ContactResultGql;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
  @Field(() => Date, {
    nullable: true,
    description:
      'When the call happened. Defaults to now; a future time is refused.',
  })
  @IsOptional()
  occurredAt?: Date;
}

@InputType()
export class AddOrderItemInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => ID) @IsNumberString() skuId!: string;
  @Field(() => OrderItemKindGql)
  @IsEnum(OrderItemKindGql)
  kind!: OrderItemKindGql;
  @Field(() => Int) @IsInt() @IsPositive() qty!: number;
  @Field({
    nullable: true,
    description:
      'Decimal string. Operator override of the tier default; rejected on primary and free-gift lines.',
  })
  @IsOptional()
  @IsNumberString()
  unitPrice?: string;
}

@InputType()
export class UpdateOrderItemInput {
  @Field(() => ID) @IsNumberString() itemId!: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @IsPositive()
  qty?: number;
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  unitPrice?: string;
}

@InputType()
export class SetPrimaryTotalInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field({ description: 'Decimal string.' })
  @IsNumberString()
  total!: string;
}

@InputType()
export class RequestFinalTotalInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field({ description: 'Decimal string. Must be >= primaryTotal.' })
  @IsNumberString()
  total!: string;
}

@InputType()
export class DecideFinalTotalRequestInput {
  @Field(() => ID) @IsNumberString() requestId!: string;
  @Field() @IsBoolean() approve!: boolean;
  @Field({ nullable: true, description: 'Optional reason, rejections only.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

@ObjectType('FinalPriceRequest')
export class FinalPriceRequestModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) orderId!: string;
  @Field({ description: 'pending | approved | rejected' }) status!: string;
  @Field() oldTotal!: string;
  @Field() newTotal!: string;
  @Field(() => String, { nullable: true }) rejectReason!: string | null;
  @Field(() => ID) requestedById!: string;
  @Field(() => String, { nullable: true }) requestedByName!: string | null;
  @Field(() => String, { nullable: true }) decidedByName!: string | null;
  @Field() createdAt!: Date;
  @Field(() => Date, { nullable: true }) decidedAt!: Date | null;
}

@InputType()
export class SetFinalTotalInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field({
    nullable: true,
    description:
      'Decimal string, or NULL to clear the override so the customer pays the order total. Must be >= primaryTotal.',
  })
  @IsOptional()
  @IsNumberString()
  total?: string;
}

/**
 * Assign (or clear) the OPERATOR of one or more orders.
 *
 * The operator is `orders.agent_id` — the same column call-logging already
 * writes — reused as "who owns this order". Setting it is how a supervisor
 * hands a slice of the queue to an agent; that agent's non-privileged scope
 * (`OrdersService.scopeFor`) then surfaces exactly those rows as "My Orders".
 *
 * `agentId: null` unassigns. Batched because the natural gesture is "tick ten
 * rows, assign them to Sara" — one statement, not ten round trips.
 */
@InputType()
export class AssignOrdersInput {
  @Field(() => [ID])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsNumberString({}, { each: true })
  orderIds!: string[];

  @Field(() => ID, {
    nullable: true,
    description: 'The staff user to assign as operator, or NULL to unassign.',
  })
  @IsOptional()
  @IsNumberString()
  agentId?: string;
}

/**
 * Move a selection of orders to ONE chosen status.
 *
 * Capped at 200 like `AssignOrdersInput` — that is `MAX_PER_PAGE`, so it is
 * every row the queue can have ticked at once, and it keeps the server-side
 * fan-out (one transaction per order) bounded. A day's 2,000-order throughput
 * is many bulk actions, not one giant selection.
 */
/** A ticked selection for a bulk action that needs nothing else (Set as paid, Reset). */
@InputType()
export class BulkOrderIdsInput {
  @Field(() => [ID])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsNumberString({}, { each: true })
  orderIds!: string[];
}

@InputType()
export class BulkTransitionOrdersInput {
  @Field(() => [ID])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsNumberString({}, { each: true })
  orderIds!: string[];

  @Field(() => OrderStatusGql, { description: 'The single target status.' })
  @IsEnum(OrderStatusGql)
  to!: OrderStatusGql;

  @Field(() => Int, {
    nullable: true,
    description:
      'Required when `to` is `cancelled` or `returned`. Applied to every order in the batch.',
  })
  @IsOptional()
  @IsInt()
  cancelReasonId?: number;

  @Field(() => Date, {
    nullable: true,
    description:
      'Required when `to` is `delayed`. Applied to every order in the batch.',
  })
  @IsOptional()
  delayedTo?: Date;
}

/** One assignable operator, for the Assign dialog's picker. */
@ObjectType('OrderAgentOption')
export class OrderAgentOptionModel {
  @Field(() => ID) id!: string;
  @Field() label!: string;
}

/**
 * One marketer/merchant, for the queue's Marketer filter. Same `{id,label}`
 * shape as the agent option; a distinct type only so the two can diverge.
 */
@ObjectType('OrderMarketerOption')
export class OrderMarketerOptionModel {
  @Field(() => ID) id!: string;
  @Field() label!: string;
}

/** One product hit, for the queue's Product filter (server-searched). */
@ObjectType('OrderProductFilterOption')
export class OrderProductFilterOptionModel {
  @Field(() => Int) productId!: number;
  @Field() titleEn!: string;
  @Field() titleAr!: string;
  @Field(() => String, { nullable: true }) thumbnail!: string | null;
}

/** One SKU hit, for the queue's SKU filter (server-searched). */
@ObjectType('OrderSkuFilterOption')
export class OrderSkuFilterOptionModel {
  @Field(() => ID) skuId!: string;
  @Field() code!: string;
  @Field() titleEn!: string;
  @Field() titleAr!: string;
  @Field(() => String, { nullable: true }) variety!: string | null;
}

/**
 * The navbar omni-search — one hit, orders side.
 *
 * `thumbnail` is the first primary line's product image (the same follow-up the
 * queue list does), null when the order has no line yet — the client renders a
 * placeholder square. `phone` is the raw stored national number; the box shows
 * it under the client name.
 */
@ObjectType('QuickSearchOrder')
export class QuickSearchOrderModel {
  @Field(() => ID) id!: string;
  @Field() clientName!: string;
  @Field(() => String, { nullable: true }) phone!: string | null;
  @Field(() => String, { nullable: true }) thumbnail!: string | null;
}

/** The navbar omni-search — one hit, products side. `price` is DECIMAL as a
 * string (never a double), null when the product has no base price set.
 * `slug` is the public storefront's path segment — the caller needs it to
 * decide where the hit goes (admin → edit page by id, merchant → the public
 * marketplace page, which is only ever addressed by slug, never id). */
@ObjectType('QuickSearchProduct')
export class QuickSearchProductModel {
  @Field(() => ID) id!: string;
  @Field() titleEn!: string;
  @Field() titleAr!: string;
  @Field() slug!: string;
  @Field(() => String, { nullable: true }) thumbnail!: string | null;
  @Field(() => String, { nullable: true }) price!: string | null;
}

/**
 * Navbar omni-search result. Two bounded lists (≤6 each), never paginated — a
 * dropdown, not a page. Sections the caller cannot see are empty, not omitted.
 */
@ObjectType('QuickSearch')
export class QuickSearchModel {
  @Field(() => [QuickSearchOrderModel]) orders!: QuickSearchOrderModel[];
  @Field(() => [QuickSearchProductModel]) products!: QuickSearchProductModel[];
}

/**
 * Delete-confirmation payload for the queue's Delete action (single or bulk).
 *
 * NOT `adminArchivePreview`: the `order` cascade plan is childless (see
 * cascade-plan.ts), so that preview only ever says "1 record". This reports the
 * children the archive keeps but hides, and names the orders it must refuse.
 */
@ObjectType('OrderDeleteLink')
export class OrderDeleteLinkModel {
  @Field() label!: string;
  @Field(() => Int) count!: number;
}

@ObjectType('OrderDeleteBlocker')
export class OrderDeleteBlockerModel {
  @Field(() => ID) id!: string;
  @Field() reason!: string;
}

@ObjectType('OrderDeletePreview')
export class OrderDeletePreviewModel {
  @Field(() => Int, {
    description: 'Orders in the selection the caller may archive right now.',
  })
  archivable!: number;

  @Field(() => [OrderDeleteBlockerModel], {
    description: 'Orders that cannot be archived, each with the reason.',
  })
  blockers!: OrderDeleteBlockerModel[];

  @Field(() => [OrderDeleteLinkModel], {
    description:
      'Attached records across the selection — kept, hidden with the order.',
  })
  links!: OrderDeleteLinkModel[];
}

/** Shared args for the queue's server-searched filter option lists. */
@ArgsType()
export class OrderFilterOptionArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  search?: string;

  @Field(() => Int, { nullable: true, description: 'Default 20, hard cap 50.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number;
}

/** One free-form pair on the order. Replaces the stored object wholesale. */
@InputType()
export class OrderExtraInput {
  @Field() @IsString() @MaxLength(60) key!: string;
  @Field() @IsString() @MaxLength(500) value!: string;
}

/**
 * The client form.
 *
 * NOTE WHAT IS NOT HERE: `countryId`. One order is one country — the delivery
 * fee is a snapshot of it, every SKU was validated against it, and the stock
 * pool is scoped to it. Accepting one from the client would be accepting a
 * caller-supplied stock pool. The city is validated against the ORDER's country
 * instead.
 *
 * `phone` is whatever was typed or pasted, and `phoneCode` is a HINT — the
 * server normalises the pair and a pasted foreign prefix wins. A client-side
 * concat of the two would defeat the unique index on `clients.phone_e164`.
 */
@InputType()
export class UpdateOrderClientInput {
  @Field(() => ID) @IsNumberString() orderId!: string;

  @Field() @IsString() @MaxLength(120) name!: string;
  @Field({
    description:
      'Dial prefix, digits only. A hint — a pasted prefix overrides it.',
  })
  @IsString()
  @MaxLength(6)
  phoneCode!: string;
  @Field({ description: 'As typed or pasted. Normalised server-side.' })
  @IsString()
  @MaxLength(32)
  phone!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phoneAlt?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(190)
  email?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  cityId?: string;
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  areaId?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(190)
  nationalAddress?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @Field({
    nullable: true,
    description: 'Decimal string. Sent WITH lng or not at all.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  lat?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  lng?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @Field(() => [OrderExtraInput], { nullable: true })
  @IsOptional()
  extra?: OrderExtraInput[];
}

@ArgsType()
export class OrderPickerArgs {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => OrderItemKindGql, {
    description:
      'Which list to open. Each kind has its own eligibility rule, and the picker only ever offers what addOrderItem would accept.',
  })
  @IsEnum(OrderItemKindGql)
  kind!: OrderItemKindGql;

  @Field(() => ID, {
    nullable: true,
    description:
      "Cross-sell only (036): the primary line's SKU the picker was opened from. Cross-sell is a SKU→SKU edge, so the list is exactly the targets of THIS variant's `sku_cross_sells` rows.",
  })
  @IsOptional()
  @IsString()
  sourceSkuId?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  search?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @IsPositive()
  categoryId?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number;
}
