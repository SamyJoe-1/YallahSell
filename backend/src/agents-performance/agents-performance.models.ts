import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';

/**
 * Agent performance — the roster view.
 *
 * Insights answers "how is the operation doing"; this answers "how is EACH
 * agent doing", at three grains of the same row set: per agent (the
 * scorecard), per day (the desk board), and per agent-per-day (the detail
 * grid an investigation opens). All three are derived from one query pair —
 * agent-attributed orders and agent-logged contacts, both bucketed by day —
 * so the three tables can never disagree about the desk's totals.
 *
 * Reuses `ReportFilterInput` — same filter bar as Reports and Insights.
 *
 * NO QUOTA / TARGET / ATTAINMENT FIELDS. The schema has no table for a
 * planned target, per-agent or otherwise (see `catalog/schema.prisma` —
 * nothing named target/quota/kpi outside foreign-key columns). A page that
 * invents a quota number is a page that lies about who is underperforming;
 * this reports only what the database actually recorded. Wire a real target
 * table first if that comparison is wanted.
 *
 * MONEY IS A STRING (DECIMAL columns). Rates are fractions (0..1).
 */

@ObjectType()
export class AgentPerfSummaryModel {
  /** Agents with at least one assigned order or logged contact in the window. */
  @Field(() => Int) activeAgents!: number;
  @Field(() => Int) activeAgentsPrev!: number;

  @Field(() => Int) handled!: number;
  @Field(() => Int) confirmed!: number;
  /**
   * Confirmation-rate denominator: every order except `duplicated` and
   * `pending`, and except `type = 'logistic'` — a logistic order is handed
   * to us already confirmed and never passes through this step.
   */
  @Field(() => Int) confirmDenom!: number;
  @Field(() => Float) confirmRate!: number;
  @Field(() => Float) confirmRatePrev!: number;

  /**
   * Delivery-rate denominator: orders that reached a shipping outcome —
   * `wfd`, `dip`, `delivered`, `returned`. `confirmed` is excluded — it has
   * not reached logistics yet.
   */
  @Field(() => Int) deliveryDenom!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Float) deliveryRate!: number;
  @Field(() => Float) deliveryRatePrev!: number;

  /** answered ÷ (answered + no_answer). `sent` excluded from both parts. */
  @Field(() => Int) answered!: number;
  @Field(() => Int) noAnswer!: number;
  @Field(() => Float) answerRate!: number;
  @Field(() => Float) answerRatePrev!: number;

  /** Delivered-order revenue, split evenly across active agent-days for the trend. */
  @Field() revenue!: string;
  @Field() revenuePrev!: string;
  /** `revenue` above the primary price (final − primary), same orders. */
  @Field() revenueLift!: string;
}

@ObjectType()
export class AgentPerfTrendBucketModel {
  @Field() key!: string;
  @Field() label!: string;
  @Field(() => Int) activeAgents!: number;
  @Field(() => Int) handled!: number;
  @Field(() => Int) confirmed!: number;
  @Field(() => Int) confirmDenom!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) deliveryDenom!: number;
  @Field(() => Int) answered!: number;
  @Field(() => Int) noAnswer!: number;
  @Field() revenue!: string;
}

/** Shared shape of a performance row, whatever it is rolled up by. */
@ObjectType()
export class AgentPerfRowModel {
  @Field(() => Int) orders!: number;
  @Field(() => Int) handled!: number;
  @Field(() => Int) confirmed!: number;
  @Field(() => Int) confirmDenom!: number;
  @Field(() => Float) confirmRate!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) deliveryDenom!: number;
  @Field(() => Float) deliveryRate!: number;
  @Field(() => Int) answered!: number;
  @Field(() => Int) noAnswer!: number;
  @Field(() => Float) answerRate!: number;
  /** Orders on hold (pending / processing / no answer). */
  @Field(() => Int) hold!: number;
  @Field(() => Int) delayed!: number;
  /** cancelled + duplicated, as on the status breakdown. */
  @Field(() => Int) cancelled!: number;
  @Field(() => Int) returned!: number;
  /** Grand total of confirmed-or-beyond orders (confirmed/wfd/dip/delivered/returned, any type). */
  @Field() expectedRevenue!: string;
  /** `expectedRevenue` above the primary price (final − primary), same orders. */
  @Field() expectedLift!: string;
  /** Grand total of DELIVERED orders. */
  @Field() sales!: string;
  /** `sales` above the primary price (final − primary), same orders. */
  @Field() salesLift!: string;
}

@ObjectType()
export class AgentPerfAgentModel extends AgentPerfRowModel {
  @Field(() => ID) agentId!: string;
  @Field() name!: string;
  @Field() username!: string;
  @Field({ nullable: true }) avatar?: string;
  /** Distinct days this agent had any activity in the window. */
  @Field(() => Int) daysActive!: number;
}

@ObjectType()
export class AgentPerfDateModel extends AgentPerfRowModel {
  @Field() date!: string;
  @Field(() => Int) activeAgents!: number;
}

@ObjectType()
export class AgentPerfDetailModel extends AgentPerfRowModel {
  @Field() date!: string;
  @Field(() => ID) agentId!: string;
  @Field() name!: string;
  @Field() username!: string;
  @Field({ nullable: true }) avatar?: string;
}

@ObjectType()
export class AgentPerfPayloadModel {
  @Field() displayCurrency!: string;
  @Field() displayCurrencySymbol!: string;
  @Field() converted!: boolean;
  @Field() grain!: string;

  @Field(() => AgentPerfSummaryModel) summary!: AgentPerfSummaryModel;
  @Field(() => [AgentPerfTrendBucketModel]) trend!: AgentPerfTrendBucketModel[];
  @Field(() => [AgentPerfAgentModel]) byAgent!: AgentPerfAgentModel[];
  @Field(() => [AgentPerfDateModel]) byDate!: AgentPerfDateModel[];
  @Field(() => [AgentPerfDetailModel]) detail!: AgentPerfDetailModel[];
}
