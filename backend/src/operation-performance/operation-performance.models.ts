import {
  Field,
  Float,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * Operation Performance — HOW LONG each leg of an order takes.
 *
 * Insights reports rates and backlogs; this page reports durations: from
 * creation to the call-center verdict, from WFD to the courier's verdict, from
 * delivery to the cash. It reuses `ReportFilterInput` verbatim — same filter
 * bar, same window, same scope rules as the other report pages.
 *
 * DURATIONS ARE SECONDS (Float, averaged); `null` when nothing in the window
 * reached that leg — a dash, never a fake 0s. Rates are fractions 0..1.
 */

@ObjectType()
export class OpOrdersCardModel {
  @Field(() => Int) total!: number;
  @Field(() => Int) pending!: number;
  /** `cancelled` + `duplicated` — both are dead ends. */
  @Field(() => Int) cancelled!: number;
  /** Neither pending, cancelled nor completed — the work in progress. */
  @Field(() => Int) active!: number;
  /** call_center: confirmed. Every shipping type: delivered or returned. */
  @Field(() => Int) completed!: number;
}

@ObjectType()
export class OpCallCenterCardModel {
  /** created_at → confirmed/cancelled, non-logistic orders. The headline. */
  @Field(() => Float, { nullable: true }) processingAvg!: number | null;
  @Field(() => Int) processingCount!: number;
  /** first move out of pending → confirmed/cancelled. */
  @Field(() => Float, { nullable: true }) handlingAvg!: number | null;
  @Field(() => Int) handlingCount!: number;
  /** first move out of pending → confirmed. */
  @Field(() => Float, { nullable: true }) confirmationAvg!: number | null;
  @Field(() => Int) confirmedCount!: number;
  /** first move out of pending → cancelled (never confirmed). */
  @Field(() => Float, { nullable: true }) cancellationAvg!: number | null;
  @Field(() => Int) cancelledCount!: number;
  /** Same denominator as Insights' confirmation rate. */
  @Field(() => Int) confirmDenom!: number;
  @Field(() => Float) confirmationRate!: number;
  @Field(() => Float) cancellationRate!: number;
}

@ObjectType()
export class OpLogisticCardModel {
  /** wfd_at → delivered/returned. The headline (and the Processing widget). */
  @Field(() => Float, { nullable: true }) processingAvg!: number | null;
  @Field(() => Int) processingCount!: number;
  /** first logistics move after wfd → delivered/returned. */
  @Field(() => Float, { nullable: true }) handlingAvg!: number | null;
  @Field(() => Int) handlingCount!: number;
  /** dip_at → delivered_at (refunds excluded — they count as returns). */
  @Field(() => Float, { nullable: true }) deliveryAvg!: number | null;
  @Field(() => Int) deliveredCount!: number;
  /** dip_at → returned_at (refunds included). */
  @Field(() => Float, { nullable: true }) returnAvg!: number | null;
  @Field(() => Int) returnedCount!: number;
  /** delivered_at → paid_at. */
  @Field(() => Float, { nullable: true }) paymentAvg!: number | null;
  @Field(() => Int) paidCount!: number;
  /** Same denominator as Insights' delivery rate (wfd/dip/delivered/returned). */
  @Field(() => Int) shipDenom!: number;
  @Field(() => Float) deliveryRate!: number;
  @Field(() => Float) returnRate!: number;
}

@ObjectType()
export class OperationPerformancePayloadModel {
  @Field(() => OpOrdersCardModel) orders!: OpOrdersCardModel;
  @Field(() => OpCallCenterCardModel) callCenter!: OpCallCenterCardModel;
  @Field(() => OpLogisticCardModel) logistic!: OpLogisticCardModel;
}

// ── The two order tables ────────────────────────────────────────────────────

export enum OpOrdersScope {
  /** Reached its end for its type (call_center: confirmed/cancelled; others: delivered/returned/cancelled). */
  FINISHED = 'FINISHED',
  /** Everything else, newest modification first. */
  OPEN = 'OPEN',
}
registerEnumType(OpOrdersScope, { name: 'OpOrdersScope' });

/** Whitelisted sort keys — the SQL expression is chosen server-side, never interpolated. */
export enum OpOrdersSort {
  ID = 'ID',
  CREATED = 'CREATED',
  UPDATED = 'UPDATED',
  STATUS = 'STATUS',
  HANDLING = 'HANDLING',
  CONFIRMATION = 'CONFIRMATION',
  DELIVERY = 'DELIVERY',
  PAYMENT = 'PAYMENT',
}
registerEnumType(OpOrdersSort, { name: 'OpOrdersSort' });

export enum OpSortDir {
  ASC = 'ASC',
  DESC = 'DESC',
}
registerEnumType(OpSortDir, { name: 'OpSortDir' });

@InputType()
export class OpOrdersPageInput {
  @Field(() => OpOrdersScope)
  @IsEnum(OpOrdersScope)
  scope!: OpOrdersScope;

  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(100_000)
  page!: number;

  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize!: number;

  @Field(() => OpOrdersSort, { nullable: true })
  @IsOptional()
  @IsEnum(OpOrdersSort)
  sort?: OpOrdersSort;

  @Field(() => OpSortDir, { nullable: true })
  @IsOptional()
  @IsEnum(OpSortDir)
  dir?: OpSortDir;
}

/**
 * One order's stage clocks. Timestamps only — the durations are derived by the
 * client, because an OPEN order's "so far" is clock-dependent and a cached
 * duration would be wrong the moment after it was written (doctrine 5.1).
 */
@ObjectType()
export class OpOrderRowModel {
  @Field(() => ID) id!: string;
  @Field() type!: string;
  @Field() status!: string;
  @Field() payment!: string;
  @Field() createdAt!: Date;
  @Field() updatedAt!: Date;
  @Field(() => Date, { nullable: true }) handledAt!: Date | null;
  /** The moment the order reached its end for its type; null while open. */
  @Field(() => Date, { nullable: true }) endedAt!: Date | null;
  @Field(() => Date, { nullable: true }) confirmedAt!: Date | null;
  @Field(() => Date, { nullable: true }) cancelledAt!: Date | null;
  @Field(() => Date, { nullable: true }) wfdAt!: Date | null;
  @Field(() => Date, { nullable: true }) dipAt!: Date | null;
  @Field(() => Date, { nullable: true }) deliveredAt!: Date | null;
  @Field(() => Date, { nullable: true }) returnedAt!: Date | null;
  @Field(() => Date, { nullable: true }) paidAt!: Date | null;
}

@ObjectType()
export class OpOrdersPageModel {
  @Field(() => [OpOrderRowModel]) rows!: OpOrderRowModel[];
  @Field(() => Int) total!: number;
  @Field(() => Int) page!: number;
  @Field(() => Int) pageSize!: number;
  /**
   * The DB clock at read time, uncached. The client measures an open order's
   * "so far" against THIS, not `Date.now()`, so a host whose stored timestamps
   * sit on a different offset than the browser still reads correctly.
   */
  @Field() serverNow!: Date;
}
