import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';

/**
 * Insights & performance — the OPERATIONAL view.
 *
 * Reports answers "how much did we make". This answers "where is it leaking":
 * which status bucket orders are stuck in, which agent closes calls, how the
 * fulfilment outcome mix moves over the window, and when the phones ring.
 *
 * It reuses `ReportFilterInput` verbatim — the two pages carry the SAME filter
 * bar (window, date type, markets, product, merchant, agent), and a second copy
 * of that input type is a second place for the two to drift apart.
 *
 * MONEY IS A STRING (DECIMAL columns; a Float loses cents). `Float` is only for
 * rates in 0..1; `Int` only for counts.
 */

@ObjectType()
export class InsightsSummaryModel {
  // ── Card 1 — Marketplace / Products ───────────────────────────────────────
  /** Products live on the marketplace: `is_dropshipping` AND `accepted_admin`. Admin card only. */
  @Field(() => Int) marketplaceProducts!: number;
  /** Every non-deleted product, marketplace or wholesale — the denominator. Admin card only. */
  @Field(() => Int) productsTotal!: number;
  /**
   * MERCHANT view of card 1: distinct products from this merchant's own
   * product list. Populated only when the query is scoped to one merchant
   * (`reports.viewOwn`); `null` on the staff/admin view, where the two fields
   * above are shown instead.
   */
  @Field(() => Int, { nullable: true }) myProductsCount?: number | null;

  // ── Card 2 / 3 — the two settlement rates ─────────────────────────────────
  /**
   * Every order in the window EXCEPT `pending`. A "work started" count shown
   * on its own card — NOT the rate denominator below (see `deliveryDenom`/
   * `confirmDenom`).
   */
  @Field(() => Int) handled!: number;
  @Field(() => Int) handledPrev!: number;

  /**
   * Delivery/return-rate denominator: orders that reached a shipping outcome
   * — `wfd`, `dip`, `delivered`, `returned`. `confirmed` is excluded — it
   * has not reached logistics yet.
   */
  @Field(() => Int) deliveryDenom!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Float) deliveryRate!: number;
  @Field(() => Float) deliveryRatePrev!: number;

  @Field(() => Int) returned!: number;
  @Field(() => Float) returnRate!: number;
  @Field(() => Float) returnRatePrev!: number;

  // ── Card 4 — Calls ────────────────────────────────────────────────────────
  /** Every contact logged against a matched order, all three channels. */
  @Field(() => Int) calls!: number;
  @Field(() => Int) callsPrev!: number;
  @Field(() => Int) callsPhone!: number;
  @Field(() => Int) callsWhatsapp!: number;
  @Field(() => Int) callsEmail!: number;

  // ── Operational health gauges ─────────────────────────────────────────────
  /**
   * Confirmation-rate denominator: every order except `duplicated` and
   * `pending`, and except `type = 'logistic'` (a logistic order is handed to
   * us already confirmed and never passes through this step — see
   * `CONFIRMATION_ELIGIBLE`).
   */
  @Field(() => Int) confirmDenom!: number;
  /** Reached confirmation (confirmed/wfd/dip/delivered/returned, non-logistic) ÷ `confirmDenom`. */
  @Field(() => Float) confirmationRate!: number;
  /**
   * answered ÷ (answered + no_answer). `sent` is EXCLUDED: a WhatsApp message
   * that was delivered but never replied to is not a call that went unanswered,
   * and folding it into the denominator drags every agent's rate down by a
   * number that says nothing about the agent.
   */
  @Field(() => Float) answerRate!: number;
  @Field(() => Int) answered!: number;
  @Field(() => Int) noAnswer!: number;
  @Field(() => Int) sent!: number;

  /** Orders still at `pending` — nobody has started on them. Should be 0. */
  @Field(() => Int) pending!: number;
}

@ObjectType()
export class InsightsTrendBucketModel {
  @Field() key!: string;
  @Field() label!: string;

  @Field(() => Int) orders!: number;
  /** Orders in this bucket that are not `pending`. Its own metric — not a rate denominator. */
  @Field(() => Int) handled!: number;
  /** Reached confirmation (non-logistic). */
  @Field(() => Int) confirmed!: number;
  /** Confirmation-rate denominator for this bucket — see `InsightsSummaryModel.confirmDenom`. */
  @Field(() => Int) confirmDenom!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) returned!: number;
  /** Delivery/return-rate denominator for this bucket — see `InsightsSummaryModel.deliveryDenom`. */
  @Field(() => Int) deliveryDenom!: number;
  /** `wfd` + `dip` — with a carrier, not yet settled. */
  @Field(() => Int) inTransit!: number;
  /** Contacts logged against orders whose chosen date falls in this bucket. */
  @Field(() => Int) calls!: number;
}

/**
 * One row of the status breakdown. The ten order statuses folded into the seven
 * groups an operator actually steers by, each carrying the raw statuses behind
 * it so the grouping is auditable rather than magic.
 */
@ObjectType()
export class InsightsStatusChildModel {
  @Field() key!: string;
  @Field() label!: string;
  @Field(() => [String]) statuses!: string[];
  @Field(() => Int) count!: number;
  /** `count` ÷ the PARENT group's total (not all orders). */
  @Field(() => Float) share!: number;
}

@ObjectType()
export class InsightsStatusGroupModel {
  @Field() key!: string;
  @Field() label!: string;
  /** The raw `orders.status` values summed into this row. */
  @Field(() => [String]) statuses!: string[];
  @Field(() => Int) count!: number;
  /** `count` ÷ all orders in the window. */
  @Field(() => Float) share!: number;
  /** Sub-statuses merged into this group (On Hold, In transit); empty otherwise. */
  @Field(() => [InsightsStatusChildModel]) children!: InsightsStatusChildModel[];
}

@ObjectType()
export class InsightsAgentModel {
  @Field(() => ID) agentId!: string;
  @Field() name!: string;
  @Field() username!: string;
  @Field({ nullable: true }) avatar?: string;

  // Calls — `sent` excluded from both parts of the rate.
  @Field(() => Int) answered!: number;
  @Field(() => Int) noAnswer!: number;
  /** answered + no_answer. NOT the row count: `sent` is not a reachable call. */
  @Field(() => Int) calls!: number;
  @Field(() => Float) answerRate!: number;

  // Orders this agent is assigned to, within the same window and filters.
  @Field(() => Int) orders!: number;
  @Field(() => Int) handled!: number;
  @Field(() => Int) confirmed!: number;
  @Field(() => Int) confirmDenom!: number;
  @Field(() => Float) confirmRate!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) deliveryDenom!: number;
  @Field(() => Float) deliveryRate!: number;

  /** Of `orders`: still on hold (pending / processing / no answer). */
  @Field(() => Int) hold!: number;
  @Field(() => Int) delayed!: number;
  /** Orders that contain at least one up-sell or cross-sell line (yes/no per order). */
  @Field(() => Int) liftOrders!: number;
  /** Pieces sold as up-sell / cross-sell across those orders. */
  @Field(() => Int) upPcs!: number;
  @Field(() => Int) crossPcs!: number;

  /** Grand total of this agent's confirmed-or-beyond orders, in `displayCurrency`. */
  @Field() expectedRevenue!: string;
  /** `expectedRevenue` above the primary price (final − primary), same orders. */
  @Field() expectedLift!: string;
  /** Grand total of this agent's DELIVERED orders, in `displayCurrency`. */
  @Field() sales!: string;
  /** `sales` above the primary price (final − primary), same orders. */
  @Field() salesLift!: string;
}

/** One merchant row of the Merchants leaderboard. */
@ObjectType()
export class InsightsMerchantModel {
  @Field(() => ID) merchantId!: string;
  /** Real name for a `users.viewPii` holder, `*******` otherwise — applied per request, never cached. */
  @Field() name!: string;

  /** Total leads (orders) created in the window. */
  @Field(() => Int) leads!: number;
  /** Leads still on hold (pending / processing / no answer). */
  @Field(() => Int) hold!: number;
  @Field(() => Int) delayed!: number;
  /** Leads that contain at least one up-sell or cross-sell line (yes/no per lead). */
  @Field(() => Int) liftOrders!: number;
  /** Pieces sold as up-sell / cross-sell across those leads. */
  @Field(() => Int) upPcs!: number;
  @Field(() => Int) crossPcs!: number;

  @Field(() => Int) confirmed!: number;
  @Field(() => Int) confirmDenom!: number;
  @Field(() => Float) confirmRate!: number;

  @Field(() => Int) cancelled!: number;
  @Field(() => Float) cancelRate!: number;

  @Field(() => Int) delivered!: number;
  @Field(() => Int) deliveryDenom!: number;
  @Field(() => Float) deliveryRate!: number;

  @Field(() => Int) returned!: number;
  @Field(() => Float) returnRate!: number;

  @Field() expectedRevenue!: string;
  @Field() expectedLift!: string;
  @Field() sales!: string;
  @Field() salesLift!: string;
}

/** One cell of the call-load grid. Sparse: only hours that saw a contact. */
@ObjectType()
export class InsightsCallCellModel {
  /** 0 = Sunday … 6 = Saturday. */
  @Field(() => Int) weekday!: number;
  /** 0–23, UTC — the column the connection stores timestamps in. */
  @Field(() => Int) hour!: number;
  /** Every contact logged in this cell, any result. */
  @Field(() => Int) calls!: number;
  /** `result = 'answered'`. */
  @Field(() => Int) answered!: number;
  /** `result = 'no_answer'`. */
  @Field(() => Int) noAnswer!: number;
  /** `result = 'sent'` — a WhatsApp/email contact that went through ("Contacted"). */
  @Field(() => Int) sent!: number;
}

@ObjectType()
export class InsightsPayloadModel {
  @Field() displayCurrency!: string;
  @Field() displayCurrencySymbol!: string;
  @Field() converted!: boolean;
  @Field() grain!: string;

  @Field(() => InsightsSummaryModel) summary!: InsightsSummaryModel;
  @Field(() => [InsightsTrendBucketModel]) trend!: InsightsTrendBucketModel[];
  @Field(() => [InsightsStatusGroupModel]) statusGroups!: InsightsStatusGroupModel[];
  @Field(() => [InsightsAgentModel]) agents!: InsightsAgentModel[];
  @Field(() => [InsightsMerchantModel]) merchants!: InsightsMerchantModel[];
  @Field(() => [InsightsCallCellModel]) callLoad!: InsightsCallCellModel[];
}
