import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';
import { TxnDetailModel } from '../wallet/manual-txn';

/**
 * Trader wallet, API surface (140). Money crosses the wire as decimal strings;
 * `*Base` is USD, `*Src` is the same money in `currencyCode`.
 */

export enum TraderWalletTxnKindGql {
  order = 'order',
  refund = 'refund',
  withdrawal = 'withdrawal',
  compensate = 'compensate',
  deduct = 'deduct',
}
registerEnumType(TraderWalletTxnKindGql, {
  name: 'TraderWalletTxnKind',
  description:
    'order = the due amount of one paid order; refund = its exact negative mirror; withdrawal = money paid out to the trader; compensate / deduct = money staff added / took off by hand.',
});

export enum TraderWalletTxnStatusGql {
  approved = 'approved',
  pending = 'pending',
  rejected = 'rejected',
}
registerEnumType(TraderWalletTxnStatusGql, {
  name: 'TraderWalletTxnStatus',
  description: 'Only approved rows count in the balance.',
});

/** Pieces and money of one order stage, shown as a pill under the main number. */
@ObjectType('TraderWalletStage')
export class TraderWalletStageModel {
  /** Orders that hold at least one of this trader's lines. */
  @Field(() => Int) orders!: number;
  @Field(() => Int) pieces!: number;
  @Field() base!: string;
  @Field() src!: string;
  /** Currency of `src`: the wallet's own, or USD when the stage mixes several. */
  @Field() currencyCode!: string;
}

@ObjectType('TraderWalletOverview')
export class TraderWalletOverviewModel {
  @Field(() => Int) traderId!: number;
  @Field() traderName!: string;
  @Field() traderCode!: string;
  /** The wallet's one currency, or USD when its money spans several. */
  @Field() currencyCode!: string;
  /** Approved credits minus refunds. */
  @Field() dueSrc!: string;
  @Field() dueBase!: string;
  @Field() withdrawnSrc!: string;
  @Field() withdrawnBase!: string;
  /** Due minus withdrawn, plus compensations, minus deductions. Negative = the trader owes it back. */
  @Field() availableSrc!: string;
  @Field() availableBase!: string;
  /** Pieces in the Transit pop-up: WFD, DIP and delivered, orders still unpaid. */
  @Field(() => Int) transitPieces!: number;
  /** Orders in WFD or DIP. Money is an estimate at today's due amounts. */
  @Field(() => TraderWalletStageModel) dispatching!: TraderWalletStageModel;
  /** Delivered orders, paid (frozen money) or still unpaid (estimate). */
  @Field(() => TraderWalletStageModel) delivered!: TraderWalletStageModel;
  @Field(() => TraderWalletStageModel) returned!: TraderWalletStageModel;
}

@ObjectType('TraderWalletTxnRow')
export class TraderWalletTxnRowModel {
  @Field(() => ID) id!: string;
  @Field(() => TraderWalletTxnKindGql) kind!: TraderWalletTxnKindGql;
  @Field() label!: string;
  @Field(() => TraderWalletTxnStatusGql) status!: TraderWalletTxnStatusGql;
  @Field(() => Int) traderId!: number;
  @Field(() => ID, { nullable: true }) orderId!: string | null;
  @Field(() => String, { nullable: true }) orderStatus!: string | null;
  @Field(() => String, { nullable: true }) countryCode!: string | null;
  @Field(() => String, { nullable: true }) countryName!: string | null;
  @Field(() => Int) qty!: number;
  @Field() grossBase!: string;
  @Field() grossSrc!: string;
  @Field() currencyCode!: string;
  @Field() exchangeRate!: string;
  @Field(() => String, { nullable: true }) note!: string | null;
  @Field(() => String, { nullable: true }) proofUrl!: string | null;
  /** 141 — what staff typed on a compensation / deduction. */
  @Field(() => [TxnDetailModel], { nullable: true })
  details!: TxnDetailModel[] | null;
  @Field() createdAt!: Date;
  @Field(() => Date, { nullable: true }) decidedAt!: Date | null;
}

@ObjectType('TraderWalletTxnPage')
export class TraderWalletTxnPageModel {
  @Field(() => [TraderWalletTxnRowModel]) rows!: TraderWalletTxnRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/** Approved rows over the whole filtered set, one line per currency. */
@ObjectType('TraderWalletTotal')
export class TraderWalletTotalModel {
  @Field() currencyCode!: string;
  @Field(() => Int) count!: number;
  @Field(() => Int) qty!: number;
  @Field() amount!: string;
  @Field() amountBase!: string;
}

@ObjectType('TraderWalletLine')
export class TraderWalletLineModel {
  @Field(() => Int) productId!: number;
  @Field(() => ID) skuId!: string;
  @Field(() => String, { nullable: true }) title!: string | null;
  @Field(() => String, { nullable: true }) skuCode!: string | null;
  @Field() kind!: string;
  @Field(() => Int) qty!: number;
  /** Due per piece when the order was paid. */
  @Field() unit!: string;
  @Field() total!: string;
}

@ObjectType('TraderWalletTxnDetail')
export class TraderWalletTxnDetailModel {
  @Field(() => TraderWalletTxnRowModel) row!: TraderWalletTxnRowModel;
  @Field() traderName!: string;
  @Field() traderCode!: string;
  @Field(() => [TraderWalletLineModel]) lines!: TraderWalletLineModel[];
  @Field(() => String, { nullable: true }) createdByLabel!: string | null;
  @Field(() => String, { nullable: true }) decidedByLabel!: string | null;
  /** USD balance around this row. A row that does not count leaves it unchanged. */
  @Field() balanceBeforeBase!: string;
  @Field() balanceAfterBase!: string;
  /** The same in `balanceCurrency`; null when the balance spans currencies. */
  @Field(() => String, { nullable: true }) balanceBeforeSrc!: string | null;
  @Field(() => String, { nullable: true }) balanceAfterSrc!: string | null;
  @Field(() => String, { nullable: true }) balanceCurrency!: string | null;
  @Field(() => ID, { nullable: true }) replacesTxnId!: string | null;
  @Field(() => ID, { nullable: true }) replacedByTxnId!: string | null;
  /** Whether approve / hold / reject applies to this row right now. */
  @Field() canReview!: boolean;
  @Field() canCorrect!: boolean;
}

/** One unpaid order in WFD, DIP or delivered, with what it would earn. */
@ObjectType('TraderWalletDispatchedRow')
export class TraderWalletDispatchedRowModel {
  @Field(() => ID) orderId!: string;
  @Field() status!: string;
  @Field(() => [TraderWalletDeliveredItemModel])
  items!: TraderWalletDeliveredItemModel[];
  /** Empty when no due amount is set for its products in that country. */
  @Field(() => [TraderWalletDeliveredAmountModel])
  amounts!: TraderWalletDeliveredAmountModel[];
}

@ObjectType('TraderWalletDispatchedTotal')
export class TraderWalletDispatchedTotalModel {
  @Field(() => String, { nullable: true }) currencyCode!: string | null;
  @Field(() => Int) count!: number;
  @Field(() => Int) qty!: number;
  @Field(() => String, { nullable: true }) amount!: string | null;
}

@ObjectType('TraderWalletDispatched')
export class TraderWalletDispatchedModel {
  /** Delivered first, newest first; at most 500 delivered and 500 others. `totals` covers all. */
  @Field(() => [TraderWalletDispatchedRowModel])
  rows!: TraderWalletDispatchedRowModel[];
  @Field(() => [TraderWalletDispatchedTotalModel])
  totals!: TraderWalletDispatchedTotalModel[];
}

/** One trader's line on /traders: what the wallet cards say, unfiltered. */
@ObjectType('TraderListStat')
export class TraderListStatModel {
  @Field(() => Int) traderId!: number;
  @Field() currencyCode!: string;
  @Field() availableSrc!: string;
  @Field() availableBase!: string;
  @Field(() => TraderWalletStageModel) dispatching!: TraderWalletStageModel;
  @Field(() => TraderWalletStageModel) delivered!: TraderWalletStageModel;
  @Field(() => TraderWalletStageModel) returned!: TraderWalletStageModel;
}

/** inactive: no product linked; idle: products but no orders; else active. */
@ObjectType('TraderStatus')
export class TraderStatusModel {
  @Field(() => Int) traderId!: number;
  @Field() status!: 'active' | 'idle' | 'inactive';
}

@ObjectType('TraderWalletDeliveredItem')
export class TraderWalletDeliveredItemModel {
  @Field() sku!: string;
  @Field(() => Int) qty!: number;
}

@ObjectType('TraderWalletDeliveredAmount')
export class TraderWalletDeliveredAmountModel {
  @Field() amount!: string;
  @Field() currencyCode!: string;
}

/** A delivered order, with only this trader's lines in it. */
@ObjectType('TraderWalletDeliveredRow')
export class TraderWalletDeliveredRowModel {
  @Field(() => ID) orderId!: string;
  /** One per SKU code, pieces of all its lines added up. */
  @Field(() => [TraderWalletDeliveredItemModel])
  items!: TraderWalletDeliveredItemModel[];
  /** Credited when paid, otherwise the estimate. Empty = no due amount set. */
  @Field(() => [TraderWalletDeliveredAmountModel])
  amounts!: TraderWalletDeliveredAmountModel[];
  /** True = the trader's wallet was credited for it. */
  @Field() paid!: boolean;
  @Field() createdAt!: Date;
  @Field() updatedAt!: Date;
}

@ObjectType('TraderWalletDeliveredPage')
export class TraderWalletDeliveredPageModel {
  /** Over every page, not only this one. */
  @Field(() => Int) totalPieces!: number;
  @Field(() => [TraderWalletDeliveredAmountModel])
  totalAmounts!: TraderWalletDeliveredAmountModel[];
  @Field(() => [TraderWalletDeliveredRowModel])
  rows!: TraderWalletDeliveredRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType('TraderWalletCountry')
export class TraderWalletCountryModel {
  @Field(() => Int) id!: number;
  @Field() code!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
}

@ObjectType('TraderWalletProduct')
export class TraderWalletProductModel {
  @Field(() => Int) id!: number;
  @Field() titleEn!: string;
  @Field() titleAr!: string;
}

// ── Due Trader (the product dialog) ──────────────────────────────────────────

@ObjectType('ProductTraderDueRow')
export class ProductTraderDueRowModel {
  @Field(() => Int) countryId!: number;
  @Field() countryCode!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
  /** Null = not set, nothing is paid. */
  @Field(() => String, { nullable: true }) amount!: string | null;
  /** The saved currency, or the country's own when nothing is saved yet. */
  @Field() currencyCode!: string;
}

@ObjectType('TraderDueCurrency')
export class TraderDueCurrencyModel {
  @Field() code!: string;
  /** Units per 1 USD. */
  @Field() rate!: string;
}

@ObjectType('ProductTraderOption')
export class ProductTraderOptionModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
}

@ObjectType('ProductTraderDues')
export class ProductTraderDuesModel {
  /** One row per country the product has SKUs in. */
  @Field(() => [ProductTraderDueRowModel]) rows!: ProductTraderDueRowModel[];
  @Field(() => [TraderDueCurrencyModel]) currencies!: TraderDueCurrencyModel[];
  /** The linked traders; empty = nobody will be paid. */
  @Field(() => [ProductTraderOptionModel]) traders!: ProductTraderOptionModel[];
  /** The one who is paid. Null = several are linked and none is chosen yet. */
  @Field(() => Int, { nullable: true }) traderId!: number | null;
}

/** Above zero, at most 10 digits and 2 decimals (DECIMAL(12,2)). */
const AMOUNT = /^(?!0+(\.0+)?$)\d{1,10}(\.\d{1,2})?$/;
const AMOUNT_ERROR = {
  message: 'Enter an amount above zero, like 10 or 10.50.',
};
const CURRENCY = /^[A-Z]{3}$/;
const ROW_ID = /^\d{1,19}$/;

@InputType()
export class ProductTraderDueInput {
  @Field(() => Int) @IsInt() @Min(1) countryId!: number;
  /** Per piece. Null clears it. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(AMOUNT, AMOUNT_ERROR)
  amount?: string | null;
  @Field() @Matches(CURRENCY) currencyCode!: string;
}

@InputType()
export class SaveProductTraderDuesInput {
  @Field(() => Int) @IsInt() @Min(1) productId!: number;
  /** Who is paid, in every country. Omitted = whoever is paid now. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  traderId?: number | null;
  @Field(() => [ProductTraderDueInput])
  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => ProductTraderDueInput)
  rows!: ProductTraderDueInput[];
}

// ── Inputs ───────────────────────────────────────────────────────────────────

@InputType()
export class SetTraderWalletTxnStatusInput {
  @Field(() => ID) @Matches(ROW_ID) txnId!: string;
  @Field(() => TraderWalletTxnStatusGql)
  @IsEnum(TraderWalletTxnStatusGql)
  status!: TraderWalletTxnStatusGql;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

@InputType()
export class CorrectTraderWalletTxnInput {
  @Field(() => ID) @Matches(ROW_ID) txnId!: string;
  /** The right amount, in the transaction's own currency. */
  @Field() @Matches(AMOUNT, AMOUNT_ERROR) amount!: string;
  /** Why the old amount was wrong. */
  @Field()
  @Matches(/\S/, { message: 'Write the reason.' })
  @MaxLength(500)
  note!: string;
}

@InputType()
export class TraderWithdrawInput {
  @Field(() => Int) @IsInt() @Min(1) traderId!: number;
  @Field() @Matches(AMOUNT, AMOUNT_ERROR) amount!: string;
  /** The currency the form showed; refused when the wallet moved to another. */
  @Field() @Matches(CURRENCY) currencyCode!: string;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
  /** `/uploads/invoice-proofs/…` as returned by `uploadInvoiceProof`. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @MaxLength(500)
  @Matches(/^\/uploads\/invoice-proofs\/[A-Za-z0-9._-]+$/, {
    message: 'Invalid proof path.',
  })
  proofPath?: string | null;
  /** Generated once per form; a retry with the same key never pays twice. */
  @Field() @Matches(/^[A-Za-z0-9-]{8,64}$/) idemKey!: string;
}

@ArgsType()
export class TraderWalletTxnListArgs extends AdminListArgs {
  @Field(() => Int) @IsInt() @Min(1) traderId!: number;

  @Field(() => TraderWalletTxnStatusGql, { nullable: true })
  @IsOptional()
  @IsEnum(TraderWalletTxnStatusGql)
  status?: TraderWalletTxnStatusGql;

  @Field(() => TraderWalletTxnKindGql, { nullable: true })
  @IsOptional()
  @IsEnum(TraderWalletTxnKindGql)
  kind?: TraderWalletTxnKindGql;

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  orderIds?: string[];

  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  countryIds?: number[];

  /** Transactions that include any of these products. */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  productIds?: number[];

  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z]{3}$/)
  currencyCode?: string;

  /** USD, inclusive, signed. */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  minAmount?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  maxAmount?: string;
}
