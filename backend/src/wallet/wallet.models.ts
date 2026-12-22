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
  IsArray,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';
import { TxnDetailModel } from './manual-txn';

/**
 * Wallet, API surface (031).
 *
 * Enums are declared HERE, not imported from the generated Prisma client — same
 * rule as `orders.models.ts` / `finance.models.ts`: the published contract must
 * not change shape because an introspection re-ran.
 *
 * MONEY CROSSES THE WIRE AS `String`. Every figure below is a DECIMAL rendered
 * to a fixed-point string; a GraphQL `Float` is an IEEE double and cannot hold
 * 12.10 — and this is a wallet, where that is somebody's balance.
 *
 * The internal figure is USD (`*Base`). `*Src` fields carry the same money in
 * the order's own currency for display only, never for maths.
 */

export enum WalletTxnKindGql {
  order = 'order',
  adjustment = 'adjustment',
  payout = 'payout',
  refund = 'refund',
  commission = 'commission',
  store_fee = 'store_fee',
  agency_fee = 'agency_fee',
  compensate = 'compensate',
  deduct = 'deduct',
}
registerEnumType(WalletTxnKindGql, {
  name: 'WalletTxnKind',
  description:
    'order = one order settlement; adjustment = manual correction; payout = cash-out (reserved); refund = the negative mirror of a refunded payout; commission = the referring affiliate per-order credit for a referred merchant; store_fee = a store subscription / over-quota order fee; agency_fee = the fees an agency owes for one order of its merchants (Billing on agency); compensate / deduct = money staff added / took off by hand.',
});

/**
 * What a settled order PRODUCED — derived from the sign of `grossBase`, never
 * stored.
 *
 * Every order ends as exactly one of these, whether or not finance was ours to
 * handle:
 *
 *   payout    profit − fees came out POSITIVE. We owe the merchant.
 *   invoice   it came out NEGATIVE. He owes us. That is the ONLY outcome for a
 *             `call_center` order (it earns no profit by definition, so its
 *             fees stand alone), and the usual one for a `logistic` /
 *             `full_operation` order whose fee profile leaves finance with the
 *             client — there, we bill the work and never touch the revenue.
 *
 * DERIVED, and deliberately so: the sign of the summed ledger IS the answer,
 * and a stored copy is a second source of truth that can disagree with the
 * number printed beside it. It lives on the API rather than in the browser so
 * the grid, the drawer and the spreadsheet cannot each decide differently.
 */
export enum WalletDocTypeGql {
  payout = 'payout',
  invoice = 'invoice',
}
/**
 * What a row IS, in the words the grid's Label column uses — the filter the
 * merchant actually wants ("all my returned orders", "all withdrawals").
 * READ-SIDE ONLY: each value is a WHERE over existing columns/relations
 * (`kind`, the order's status, the linked payment's direction); nothing is
 * stored, so it can never disagree with the ledger.
 */
export enum WalletCategoryGql {
  delivered = 'delivered',
  returned = 'returned',
  other_order = 'other_order',
  withdrawal = 'withdrawal',
  invoice_payment = 'invoice_payment',
  adjustment = 'adjustment',
  payout = 'payout',
  refunded = 'refunded',
  compensate = 'compensate',
  deduct = 'deduct',
}
registerEnumType(WalletCategoryGql, { name: 'WalletCategory' });

registerEnumType(WalletDocTypeGql, {
  name: 'WalletDocType',
  description:
    'payout = we owe the merchant; invoice = he owes us. Derived from the sign of grossBase.',
});

export enum WalletTxnStatusGql {
  approved = 'approved',
  pending = 'pending',
  rejected = 'rejected',
}
registerEnumType(WalletTxnStatusGql, {
  name: 'WalletTxnStatus',
  description:
    'approved → Withdrawn Balance; pending → Pending Balance; rejected → neither.',
});

// ── Overview: the three cards ────────────────────────────────────────────────

@ObjectType('WalletOverview')
export class WalletOverviewModel {
  /** Card 1 — Σ settled money an accountant has parked. USD, decimal string. */
  @Field() pendingBase!: string;
  /** Card 2 — Σ settled money an accountant has approved, minus the hold (143). USD. */
  @Field() withdrawnBase!: string;
  /** Card 3 — Σ projected payout of the owner's OPEN finance orders. USD. */
  @Field() estimatedBase!: string;
  /** Always 'USD' — the currency every stored figure above is in. */
  @Field() baseCurrency!: string;
  /**
   * The owner's country currency, for the page's display toggle. Null until the
   * user→country link is wired; the client falls back to `baseCurrency`.
   */
  @Field(() => String, { nullable: true }) displayCurrencyCode!: string | null;

  /**
   * 046 — `withdrawnBase < 0`: the merchant OWES the platform (a services-only
   * account never earns). The card then renders as a danger-toned "Invoice"
   * instead of "Withdrawn Balance". Additive — an older client ignores it.
   */
  @Field() isInvoice!: boolean;
  /** The debt as a POSITIVE figure in `invoiceCurrency`. '0.00' when not owed. */
  @Field() invoiceAmount!: string;
  /** Single local currency of the debt, or 'USD' when it spans currencies. */
  @Field() invoiceCurrency!: string;

  /**
   * Local-currency view of each card (display only — the `*Base` USD figures
   * above stay the truth). A card is shown in local money ONLY when every row
   * behind it shares one currency; otherwise `*Currency` is 'USD' and `*Local`
   * equals the USD figure. Nullable so a cached pre-upgrade document still
   * resolves — the client treats null as "USD only".
   */
  @Field(() => String, { nullable: true }) pendingLocal?: string | null;
  @Field(() => String, { nullable: true }) pendingCurrency?: string | null;
  @Field(() => String, { nullable: true }) withdrawnLocal?: string | null;
  @Field(() => String, { nullable: true }) withdrawnCurrency?: string | null;
  /** 143 — the hold on this wallet, in `withdrawnCurrency`. Null = no hold. */
  @Field(() => String, { nullable: true }) holdLocal?: string | null;
  /** 144 — staff's comment on the hold. */
  @Field(() => String, { nullable: true }) holdNote?: string | null;
  /** 143 — the balance BEFORE the hold, in `withdrawnCurrency`. */
  @Field(() => String, { nullable: true }) balanceLocal?: string | null;
  @Field(() => String, { nullable: true }) estimatedLocal?: string | null;
  @Field(() => String, { nullable: true }) estimatedCurrency?: string | null;

  /**
   * 080 - Unpaid Balance: sum of projected payout (profit - fees) of delivered
   * Payment-ON orders still awaiting "Set as paid". Out of Estimated Revenue,
   * not yet in Available Balance. USD.
   */
  @Field() unpaidBase!: string;
  @Field(() => String, { nullable: true }) unpaidLocal?: string | null;
  @Field(() => String, { nullable: true }) unpaidCurrency?: string | null;
  /** Everything ever withdrawn (cash-outs only, not invoice payments). USD. */
  @Field() totalWithdrawnBase!: string;
  @Field(() => String, { nullable: true }) totalWithdrawnLocal?: string | null;
  @Field(() => String, { nullable: true }) totalWithdrawnCurrency?: string | null;
  /** Every fee ever charged across all of his orders, net of resets. USD. */
  @Field() feesBase!: string;
  @Field(() => String, { nullable: true }) feesLocal?: string | null;
  @Field(() => String, { nullable: true }) feesCurrency?: string | null;
}

// ── Transaction grid ────────────────────────────────────────────────────────

@ObjectType('WalletTxnRow')
export class WalletTxnRowModel {
  @Field(() => ID) id!: string;
  @Field(() => WalletTxnKindGql) kind!: WalletTxnKindGql;
  /** payout (we owe him) or invoice (he owes us). Derived from the sign. */
  @Field(() => WalletDocTypeGql) docType!: WalletDocTypeGql;
  /** Ready-made one-liner: "Payout of order #123" / "Invoice of order #123". */
  @Field() label!: string;
  @Field(() => WalletTxnStatusGql) status!: WalletTxnStatusGql;
  @Field(() => ID) userId!: string;
  /**
   * "First Last" (falls back to username) of the wallet owner, batch-resolved
   * per page from `users`. Only populated by the admin Transactions feed —
   * null on the self-service wallet grid, where the owner is the caller.
   */
  @Field(() => String, { nullable: true }) userLabel!: string | null;
  /** Set for kind 'order'. */
  @Field(() => ID, { nullable: true }) orderId!: string | null;
  @Field(() => Int, { nullable: true }) epoch!: number | null;
  /** USD, signed decimal string. The only figure the cards sum. */
  @Field() grossBase!: string;
  /** Same money in the order's currency — display only. */
  @Field(() => String, { nullable: true }) grossSrc!: string | null;
  @Field(() => String, { nullable: true }) currencyCode!: string | null;
  /**
   * The order's money in ITS currency (same as `grossSrc`), for the grid and
   * the export. All null for a row that is not an order settlement.
   *   codAmount    — the COD the customer pays (orders.grand_total)
   *   primaryTotal — the primary products' total; differs from COD when
   *                  up-sell / cross-sell lines were added
   *   feesTotal    — fees charged on the order (orders.fees_total)
   */
  @Field(() => String, { nullable: true }) codAmount?: string | null;
  /** The order's current status (e.g. "returned"). Null for non-order rows. */
  @Field(() => String, { nullable: true }) orderStatus?: string | null;
  @Field(() => String, { nullable: true }) primaryTotal?: string | null;
  @Field(() => String, { nullable: true }) feesTotal?: string | null;
  /**
   * The proof file (relative path) of a withdrawal / invoice payment row — what
   * the grid shows as a small link under the label. Null for every other row.
   */
  @Field(() => String, { nullable: true }) proofUrl?: string | null;
  /** 141 — what staff typed on a compensation / deduction. */
  @Field(() => [TxnDetailModel], { nullable: true })
  details?: TxnDetailModel[] | null;
  @Field(() => String, { nullable: true }) note!: string | null;
  @Field() createdAt!: Date;
  @Field(() => Date, { nullable: true }) decidedAt!: Date | null;
}

/**
 * One currency's footer totals over EVERY approved row the filters match — not
 * just the visible page. Order currency; `commissionBase` is the same money in
 * USD. `cod` / `fees` cover order settlements only.
 */
@ObjectType('WalletTotal')
export class WalletTotalModel {
  @Field() currencyCode!: string;
  @Field(() => Int) count!: number;
  @Field() cod!: string;
  @Field() fees!: string;
  @Field() commission!: string;
  @Field() commissionBase!: string;
}

/** One order currently in DIP (dispatched), for the wallet's "Dispatching" popup. */
@ObjectType('WalletDispatchedRow')
export class WalletDispatchedRowModel {
  @Field(() => ID) orderId!: string;
  @Field() currencyCode!: string;
  @Field() cod!: string;
  @Field() fees!: string;
}

@ObjectType('WalletDispatched')
export class WalletDispatchedModel {
  /** Newest first, capped (see WalletService.dispatched). */
  @Field(() => [WalletDispatchedRowModel]) rows!: WalletDispatchedRowModel[];
  /** Per currency, over ALL dispatched orders (not just the capped rows). */
  @Field(() => [WalletDispatchedTotalModel]) totals!: WalletDispatchedTotalModel[];
}

@ObjectType('WalletDispatchedTotal')
export class WalletDispatchedTotalModel {
  @Field() currencyCode!: string;
  @Field(() => Int) count!: number;
  @Field() cod!: string;
  @Field() fees!: string;
}

@ObjectType('WalletTxnPage')
export class WalletTxnPageModel {
  @Field(() => [WalletTxnRowModel]) rows!: WalletTxnRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Detail drawer ───────────────────────────────────────────────────────────

@ObjectType('WalletTxnFeeLine')
export class WalletTxnFeeLineModel {
  @Field() feeKey!: string;
  @Field() label!: string;
  /** Order currency. */
  @Field() amount!: string;
}

@ObjectType('WalletTxnCostLine')
export class WalletTxnCostLineModel {
  @Field(() => Int) productId!: number;
  @Field() kind!: string;
  @Field(() => Int) qty!: number;
  /** Order currency, per unit. */
  @Field() unitCost!: string;
  /** Order currency, qty × unitCost. */
  @Field() lineCost!: string;
}

@ObjectType('WalletTxnLedgerLine')
export class WalletTxnLedgerLineModel {
  @Field() account!: string;
  @Field() reason!: string;
  /** Order currency. */
  @Field() amount!: string;
  /** USD, frozen at settlement. */
  @Field() baseAmount!: string;
}

@ObjectType('WalletTxnBreakdown')
export class WalletTxnBreakdownModel {
  /** All figures in the order's currency; this is the settle() math, echoed. */
  @Field() primaryTotal!: string;
  @Field() primaryCostTotal!: string;
  /** Delivery leg + call-center leg together (what primaryNet deducts). */
  @Field() deliveryFee!: string;
  /** The call-center leg on its own (already inside `deliveryFee`). */
  @Field() callcenterFee!: string;
  /** The delivery leg on its own (`deliveryFee` − `callcenterFee`). */
  @Field() deliveryLegFee!: string;
  @Field() rtoFee!: string;
  @Field() primaryNet!: string;
  @Field() liftTotal!: string;
  @Field() liftCostTotal!: string;
  @Field() liftProfit!: string;
  @Field() marketerLiftNet!: string;
  /** Per up-sell / cross-sell fee lines from the fee profile (order_fees). */
  @Field() liftFeesTotal!: string;
  /** marketerLiftNet − liftFeesTotal: the lift profit the merchant really keeps. */
  @Field() liftNetAfterFees!: string;
  @Field() companyLiftNet!: string;
  @Field() freeGiftCost!: string;
  @Field() feesTotal!: string;
  /** primaryNet + marketerLiftNet − feesTotal. Order currency. */
  @Field() payout!: string;
  @Field() exchangeRate!: string;
}

/**
 * A withdrawal / invoice payment, the way the merchant and staff read it: what
 * moved, in both currencies, the balance around it, who decided and when, the
 * note and the proof. Only on rows that a payment produced.
 */
@ObjectType('WalletTxnPayment')
export class WalletTxnPaymentModel {
  /** `withdrawal` (we paid him) or `invoice` (he paid us). */
  @Field() direction!: string;
  @Field() source!: string;
  /** The request's own note — what the person typed, never a system string. */
  @Field(() => String, { nullable: true }) note!: string | null;
  @Field(() => String, { nullable: true }) proofUrl!: string | null;
  @Field() currencyCode!: string;
  /** Positive magnitudes: what was moved. */
  @Field() amountSrc!: string;
  @Field() amountBase!: string;
  @Field(() => Date) requestedAt!: Date;
  @Field(() => Date, { nullable: true }) decidedAt!: Date | null;
  @Field(() => String, { nullable: true }) decidedByLabel!: string | null;
  /** The invoice-payment row behind this txn (the id the edit mutation takes). */
  @Field(() => ID) paymentId!: string;
  @Field(() => ID, { nullable: true }) bankAccountId!: string | null;
  /** Frozen at create: bank name + the first account detail (133). */
  @Field(() => String, { nullable: true }) bankLabel!: string | null;
  /** True for a caller who may edit it: approved, inside the window, settle grant. */
  @Field() canEdit!: boolean;
  /** When the edit window closes; null once the payment is not live. */
  @Field(() => Date, { nullable: true }) editableUntil!: Date | null;
}

/**
 * The wallet's Withdrawn Balance around ONE transaction — on every row, order
 * settlement or payout, old or new. USD is the authority; local is USD × the
 * row's own rate. Only an approved row moves the balance; a pending / rejected
 * one shows the same figure before and after.
 */
@ObjectType('WalletTxnBalance')
export class WalletTxnBalanceModel {
  @Field() beforeBase!: string;
  @Field() afterBase!: string;
  /** What this transaction did to the balance (0 if it never counted). */
  @Field() changeBase!: string;
  @Field(() => String, { nullable: true }) beforeSrc!: string | null;
  @Field(() => String, { nullable: true }) afterSrc!: string | null;
  @Field(() => String, { nullable: true }) changeSrc!: string | null;
  /** The currency `*Src` is in; null when the row is USD only. */
  @Field(() => String, { nullable: true }) currencyCode!: string | null;
}

@ObjectType('WalletTxnDetail')
export class WalletTxnDetailModel {
  @Field(() => WalletTxnRowModel) row!: WalletTxnRowModel;
  /** Present only for kind 'order'. */
  @Field(() => String, { nullable: true }) orderStatus!: string | null;
  @Field(() => String, { nullable: true }) orderType!: string | null;
  @Field(() => Int, { nullable: true }) countryId!: number | null;
  @Field(() => [WalletTxnFeeLineModel]) fees!: WalletTxnFeeLineModel[];
  @Field(() => [WalletTxnCostLineModel]) costLines!: WalletTxnCostLineModel[];
  @Field(() => [WalletTxnLedgerLineModel]) ledger!: WalletTxnLedgerLineModel[];
  @Field(() => WalletTxnBreakdownModel, { nullable: true })
  breakdown!: WalletTxnBreakdownModel | null;
  /** Present only for a row a withdrawal / invoice payment produced. */
  @Field(() => WalletTxnPaymentModel, { nullable: true })
  payment!: WalletTxnPaymentModel | null;
  /** Balance before / after this transaction. Every row. */
  @Field(() => WalletTxnBalanceModel)
  balance!: WalletTxnBalanceModel;
  /** 109 - which revision this row is (0 = never corrected). */
  @Field(() => Int) revision!: number;
  /** 109 - the row this one replaced / the row that replaced it. */
  @Field(() => ID, { nullable: true }) replacesTxnId!: string | null;
  @Field(() => ID, { nullable: true }) replacedByTxnId!: string | null;
  /**
   * 109 - the pre-fill for the admin "Edit" form: every editable number of this
   * transaction. Null when the row cannot be corrected (payouts, rejected rows).
   */
  @Field(() => WalletTxnCorrectionDraftModel, { nullable: true })
  correctionDraft!: WalletTxnCorrectionDraftModel | null;
}

// -- Admin correction (109) ---------------------------------------------------

@ObjectType('WalletTxnCorrectionCostLine')
export class WalletTxnCorrectionCostLineModel {
  @Field(() => Int) productId!: number;
  @Field() kind!: string;
  @Field(() => Int) qty!: number;
  @Field() unitCost!: string;
}

@ObjectType('WalletTxnCorrectionFee')
export class WalletTxnCorrectionFeeModel {
  @Field() feeKey!: string;
  @Field() label!: string;
  @Field() amount!: string;
}

/** Every editable number of one transaction, in the order's currency. */
@ObjectType('WalletTxnCorrectionDraft')
export class WalletTxnCorrectionDraftModel {
  /** `order` (full breakdown) or `amount` (refund / commission: one figure). */
  @Field() mode!: string;
  @Field(() => String, { nullable: true }) amountSrc!: string | null;
  @Field(() => String, { nullable: true }) primaryTotal!: string | null;
  @Field(() => String, { nullable: true }) primaryCostTotal!: string | null;
  @Field(() => String, { nullable: true }) deliveryLegFee!: string | null;
  @Field(() => String, { nullable: true }) callcenterFee!: string | null;
  @Field(() => String, { nullable: true }) rtoFee!: string | null;
  @Field(() => String, { nullable: true }) primaryOther!: string | null;
  @Field(() => String, { nullable: true }) liftTotal!: string | null;
  @Field(() => String, { nullable: true }) liftCostTotal!: string | null;
  @Field(() => String, { nullable: true }) freeGiftCost!: string | null;
  @Field(() => String, { nullable: true }) liftOther!: string | null;
  @Field(() => [WalletTxnCorrectionCostLineModel])
  costLines!: WalletTxnCorrectionCostLineModel[];
  @Field(() => [WalletTxnCorrectionFeeModel])
  fees!: WalletTxnCorrectionFeeModel[];
}

@ObjectType('WalletTxnCorrectionPreview')
export class WalletTxnCorrectionPreviewModel {
  @Field(() => WalletTxnBreakdownModel, { nullable: true })
  breakdown!: WalletTxnBreakdownModel | null;
  @Field(() => [WalletTxnCostLineModel]) costLines!: WalletTxnCostLineModel[];
  @Field(() => [WalletTxnFeeLineModel]) fees!: WalletTxnFeeLineModel[];
  @Field(() => String, { nullable: true }) currencyCode!: string | null;
  @Field(() => String, { nullable: true }) grossSrc!: string | null;
  @Field() grossBase!: string;
  /** New minus old: what the correction adds (+) to / takes (-) from the card. */
  @Field(() => String, { nullable: true }) deltaSrc!: string | null;
  @Field() deltaBase!: string;
  /** `withdrawn` (available balance) or `pending`. */
  @Field() affects!: string;
  @Field() balanceBeforeBase!: string;
  @Field() balanceAfterBase!: string;
}

const MONEY = /^-?\d{1,10}(\.\d{1,2})?$/;

@InputType()
export class WalletCorrectionFeeInput {
  @Field() @IsString() @MaxLength(40) feeKey!: string;
  @Field() @IsString() @MaxLength(120) label!: string;
  @Field() @Matches(MONEY) amount!: string;
}

@InputType()
export class WalletCorrectionCostLineInput {
  @Field(() => Int) @IsInt() @Min(0) productId!: number;
  @Field() @IsString() @MaxLength(20) kind!: string;
  @Field(() => Int) @IsInt() @Min(0) @Max(100000) qty!: number;
  @Field() @Matches(MONEY) unitCost!: string;
}

@InputType()
export class WalletTxnCorrectionInput {
  @Field(() => ID) @IsString() @MaxLength(20) txnId!: string;
  /** Why the old transaction is rejected. Required by the confirm mutation. */
  @Field(() => String, { nullable: true }) @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) primaryTotal?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) primaryCostTotal?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) deliveryLegFee?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) callcenterFee?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) rtoFee?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) primaryOther?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) liftTotal?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) liftCostTotal?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) freeGiftCost?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) liftOther?: string;
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(MONEY) amountSrc?: string;

  @Field(() => [WalletCorrectionCostLineInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => WalletCorrectionCostLineInput)
  costLines?: WalletCorrectionCostLineInput[];

  @Field(() => [WalletCorrectionFeeInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => WalletCorrectionFeeInput)
  fees?: WalletCorrectionFeeInput[];
}

// ── Inputs ──────────────────────────────────────────────────────────────────

@InputType()
export class SetWalletTxnStatusInput {
  @Field(() => ID)
  @IsString()
  txnId!: string;

  @Field(() => WalletTxnStatusGql)
  @IsEnum(WalletTxnStatusGql)
  status!: WalletTxnStatusGql;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

@ArgsType()
export class WalletTxnListArgs extends AdminListArgs {
  /**
   * Whose wallet. Ignored unless the caller holds `wallet.viewAll`; a
   * self-service caller is always pinned to their own id by the service.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  userId?: string;

  @Field(() => WalletTxnStatusGql, { nullable: true })
  @IsOptional()
  @IsEnum(WalletTxnStatusGql)
  status?: WalletTxnStatusGql;

  @Field(() => WalletTxnKindGql, { nullable: true })
  @IsOptional()
  @IsEnum(WalletTxnKindGql)
  kind?: WalletTxnKindGql;

  /**
   * payout / invoice. Filtered as a SIGN PREDICATE on `gross_base`, not on a
   * stored column — `idx_wtxn_list` still drives the scan and the filter costs
   * nothing extra.
   */
  @Field(() => WalletDocTypeGql, { nullable: true })
  @IsOptional()
  @IsEnum(WalletDocTypeGql)
  docType?: WalletDocTypeGql;

  @Field(() => WalletCategoryGql, { nullable: true })
  @IsOptional()
  @IsEnum(WalletCategoryGql)
  category?: WalletCategoryGql;

  /** Order id. Also what `search` matches. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  orderRef?: string;

  /**
   * Several order ids at once (the filter's pasted chips). Any text is allowed
   * through — a non-numeric or non-existent id simply matches nothing. Bounded
   * so a paste cannot build an unbounded IN list.
   */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  orderIds?: string[];

  /** Countries of the ORDER behind the row (adjustments have none → excluded). */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  countryIds?: number[];

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currencyCode?: string;

  /** USD, inclusive bounds on gross_base. Decimal strings. */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  minAmount?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  maxAmount?: string;
}

/** A country that actually has wallet rows — the "Source" filter's options. */
@ObjectType('WalletCountry')
export class WalletCountryModel {
  @Field(() => Int) id!: number;
  @Field() code!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
}
