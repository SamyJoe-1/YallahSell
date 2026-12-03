import type { AgencyScopeArg } from '../scope/merchant-scope';
import {
  Field,
  Float,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { OrderTypeGql } from '../orders/orders.models';

/**
 * Reports section — the money view, wired to real order data.
 *
 * ONE query (`report`) returns everything the page draws: four headline
 * figures (+ their previous-window counterparts for the delta chips), the
 * bucketed trend behind them, the fulfilment mix, and the market / product
 * breakdowns. The page reads this object and derives nothing from a second
 * request.
 *
 * MONEY IS ALWAYS A STRING to the client — the underlying columns are DECIMAL
 * and a Float would lose cents at scale. `Float` appears only for rates
 * (0..1) and counts.
 *
 * CURRENCY: figures are reported in the single local currency of the matched
 * orders; when the selection spans more than one currency they are reported in
 * USD instead (`displayCurrency` / `converted` say which). `revenueByMarket`
 * additionally carries each row's own local figure.
 */

export enum ReportDateField {
  CREATION = 'CREATION',
  MODIFICATION = 'MODIFICATION',
  ASSIGNED = 'ASSIGNED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
  RETURNED = 'RETURNED',
}
registerEnumType(ReportDateField, {
  name: 'ReportDateField',
  description:
    'Which order timestamp the window filters on: creation / last modification / operator-assigned / delivered / cancelled / returned.',
});

export enum ReportGrainGql {
  day = 'day',
  week = 'week',
  month = 'month',
  year = 'year',
}
registerEnumType(ReportGrainGql, { name: 'ReportGrain' });

export enum ReportExportFormat {
  /** The in-house workbook writer runs client-side; only PDF is server-made. */
  XLSX = 'XLSX',
  PDF = 'PDF',
}
registerEnumType(ReportExportFormat, { name: 'ReportExportFormat' });

@InputType()
export class ReportFilterInput {
  /** Server-set by the resolver (127). NOT a GraphQL field — clients cannot send it. */
  @IsOptional()
  @IsObject()
  agencyScope?: AgencyScopeArg;

  /** Inclusive lower bound. Bare `YYYY-MM-DD` or full ISO. */
  @Field()
  @Matches(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, { message: 'from must be a date' })
  from!: string;

  /** Exclusive upper bound (a bare date is treated as end-of-day). */
  @Field()
  @Matches(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, { message: 'to must be a date' })
  to!: string;

  @Field(() => ReportDateField, { defaultValue: ReportDateField.CREATION })
  @IsIn(Object.values(ReportDateField))
  dateField: ReportDateField = ReportDateField.CREATION;

  /** Country ids (markets). Empty / omitted = all markets. */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  countryIds?: number[];

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  merchantId?: string;

  /**
   * STAFF filter (agency): only this agency's numbers = its merchants + itself.
   * Resolved server-side to a merchant set; ignored for non-staff callers.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,18}$/)
  agencyId?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  productId?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  agentId?: string;

  /** Order service type (Dropshipping / Call center / Logistic / Full operation). Omitted = all. */
  @Field(() => OrderTypeGql, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(OrderTypeGql))
  type?: OrderTypeGql;

  /** Several service types at once (the "Services" group). Unioned with `type`. */
  @Field(() => [OrderTypeGql], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsIn(Object.values(OrderTypeGql), { each: true })
  types?: OrderTypeGql[];

  /**
   * Bulk order-id lookup (Operation Performance). When present the date window
   * is NOT applied — pasting ids means "these orders", wherever they fall.
   * Capped so one request can never carry an unbounded IN list.
   */
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2000)
  @Matches(/^\d{1,18}$/, { each: true, message: 'order ids must be numeric' })
  orderIds?: string[];

  /** Override the grain the window would otherwise imply. */
  @Field(() => ReportGrainGql, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(ReportGrainGql))
  grain?: ReportGrainGql;
}

@ObjectType()
export class ReportSummaryModel {
  /** Revenue of delivered orders in the window. */
  @Field() revenue!: string;
  @Field() revenuePrev!: string;
  /** Part of `revenue` above the primary price (final − primary), same orders. */
  @Field() revenueLift!: string;

  /** Every non-deleted order in the window, any status. */
  @Field(() => Int) orders!: number;
  @Field(() => Int) ordersPrev!: number;

  /** Orders currently at `delivered`. */
  @Field(() => Int) delivered!: number;
  @Field(() => Int) deliveredPrev!: number;

  /** Revenue − product cost − operation fees, delivered orders only. */
  @Field() marginProfit!: string;
  @Field() marginProfitPrev!: string;
}

@ObjectType()
export class ReportTrendBucketModel {
  @Field() key!: string;
  @Field() label!: string;

  /** Total orders whose chosen date falls in this bucket. */
  @Field(() => Int) orders!: number;
  /** Reached confirmation — status in confirmed/wfd/dip/delivered/returned. */
  @Field(() => Int) confirmed!: number;
  @Field(() => Int) delivered!: number;

  @Field() revenue!: string;
  @Field() marginProfit!: string;

  // Fulfilment mix — the same bucket, split by outcome group.
  /** processing + no_answer */
  @Field(() => Int) mixProcessing!: number;
  /**
   * `delayed` ONLY. Everywhere else in Reports it folds into "processing"
   * like every other call-center working state, but this widget is the one
   * place the owner wants a call-back parked order visibly distinct from one
   * actively being worked.
   */
  @Field(() => Int) mixDelayed!: number;
  /** cancelled */
  @Field(() => Int) mixCancelled!: number;
  /** confirmed + wfd + dip */
  @Field(() => Int) mixInTransit!: number;
  /** delivered */
  @Field(() => Int) mixDelivered!: number;
  /** returned */
  @Field(() => Int) mixReturned!: number;

  /** Orders in this bucket with at least one up-sell line item. */
  @Field(() => Int) upsellOrders!: number;
  /** Orders in this bucket with at least one cross-sell line item. */
  @Field(() => Int) crossSellOrders!: number;
}

@ObjectType()
export class ReportMarketRevenueModel {
  @Field(() => Int) countryId!: number;
  @Field() name!: string;
  @Field() code!: string;
  /** This market's own local currency (ISO code). */
  @Field() currency!: string;
  /** Display glyph for `currency` (`country.currencySymbol`, code as fallback). */
  @Field() currencySymbol!: string;
  /** Delivered-order revenue in `currency`. */
  @Field() revenueLocal!: string;
  /** The same revenue in USD — the cross-market comparison unit. */
  @Field() revenueBase!: string;
}

@ObjectType()
export class ReportMarketPerfModel {
  @Field(() => Int) countryId!: number;
  @Field() name!: string;
  @Field() code!: string;
  @Field() currency!: string;
  /** Display glyph for `currency` (`country.currencySymbol`, code as fallback). */
  @Field() currencySymbol!: string;

  @Field(() => Int) orders!: number;
  @Field(() => Int) delivered!: number;
  /** delivered ÷ handled (every order that is not `pending`) — same denominator as `/insights`. */
  @Field(() => Float) deliveryRate!: number;
  /** returned ÷ handled (every order that is not `pending`) — same denominator as `/insights`. */
  @Field(() => Float) rtoRate!: number;

  /** In `displayCurrency`. */
  @Field() revenue!: string;
  /** `revenue` above the primary price (final − primary). */
  @Field() revenueLift!: string;
  @Field() marginProfit!: string;
}

@ObjectType()
export class ReportProductModel {
  @Field(() => ID) productId!: string;
  @Field() name!: string;
  @Field(() => String, { nullable: true }) thumbnail!: string | null;
  @Field(() => String, { nullable: true }) category!: string | null;
  @Field(() => String, { nullable: true }) slug!: string | null;
  /** 'public' | 'private' | null — which storefront page the title opens. */
  @Field(() => String, { nullable: true }) storefront!: string | null;

  /** Distinct orders in the window containing this product. */
  @Field(() => Int) orders!: number;
  @Field(() => Int) delivered!: number;
  /** delivered ÷ handled (every order that is not `pending`) — same denominator as `/insights`. */
  @Field(() => Float) deliveryRate!: number;

  /** Revenue of delivered orders containing this product (`displayCurrency`). */
  @Field() revenue!: string;
  /** `revenue` above the primary price (final − primary). */
  @Field() revenueLift!: string;
  @Field() marginProfit!: string;
}

@ObjectType()
export class ReportPayloadModel {
  /** The currency every top-level money field is expressed in (ISO code). */
  @Field() displayCurrency!: string;
  /** Display glyph for `displayCurrency` — what the UI renders (ر.س, DH, ₺, $…). */
  @Field() displayCurrencySymbol!: string;
  /** True when the selection spanned >1 currency and figures were put in USD. */
  @Field() converted!: boolean;

  @Field(() => ReportGrainGql) grain!: ReportGrainGql;

  @Field(() => ReportSummaryModel) summary!: ReportSummaryModel;
  @Field(() => [ReportTrendBucketModel]) trend!: ReportTrendBucketModel[];
  @Field(() => [ReportMarketRevenueModel]) revenueByMarket!: ReportMarketRevenueModel[];
  @Field(() => [ReportMarketPerfModel]) marketPerformance!: ReportMarketPerfModel[];
  @Field(() => [ReportProductModel]) topProducts!: ReportProductModel[];
}
