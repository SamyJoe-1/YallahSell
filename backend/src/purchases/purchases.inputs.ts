import { ArgsType, Field, Float, ID, InputType, Int } from '@nestjs/graphql';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsNumberString,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AdminListArgs } from '../admin/admin.args';
import {
  PurchaseOrderStatus,
  PurchasePaymentKind,
  PurchasePaymentState,
  PurchaseSkuKind,
  PurchaseTransport,
} from '../prisma/catalog/generated';

/** Order Purchases (145), what the API accepts. Limits match migration 145. */

export const MAX_QTY = 999_999;
export const MAX_BULK = 200;
const CURRENCY = /^[A-Z]{3}$/;
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
/** 0.01 to 999,999.99. */
const PRICE = /^(0\.(0[1-9]|[1-9]\d?)|[1-9]\d{0,5}(\.\d{1,2})?)$/;
const MONEY_TEXT = 'Enter an amount with up to two decimals.';
const QTY_TEXT = 'Enter a quantity from 1 to 999,999.';
const DATE_TEXT = 'This is not a valid date.';
/** What happens to the money of a locked order. See `assertEditable`. */
export const TOTALS_CHOICES = ['update', 'keep'] as const;
const CHOICE_TEXT = 'Choose what happens to the totals.';
const PRICE_TEXT = 'Enter a price from 0.01 to 999,999.99.';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);
/** An emptied text box means "no value", so UNIQUE columns never hold ''. */
const blankToNull = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value,
);

/** ****** is how a hidden value looks: it must never be saved over the real one. */
const notHidden = Matches(/^(?!.*\*{3})/, {
  message: 'Type the real bank details, not ******',
});

@InputType()
export class PurchaseBankInput {
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @notHidden
  @MaxLength(120)
  bankName?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @notHidden
  @MaxLength(160)
  accountName?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @notHidden
  @MaxLength(64)
  accountNumber?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @notHidden
  @MaxLength(20)
  swift?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @notHidden
  @MaxLength(50)
  iban?: string | null;
}

@InputType()
export class SavePurchaseSupplierInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field() @trim @IsString() @IsNotEmpty() @MaxLength(160) name!: string;

  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @Matches(/^\+?[0-9][0-9 ()-]{4,30}$/, {
    message: 'This is not a valid phone number',
  })
  phone?: string | null;

  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @IsEmail({}, { message: 'This is not a valid email' })
  @MaxLength(190)
  email?: string | null;

  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @Matches(/^\/uploads\/[A-Za-z0-9/_-]+\.(jpg|png|webp)$/)
  @MaxLength(500)
  logo?: string | null;

  @Field() @Matches(CURRENCY) currencyCode!: string;

  /** Left out = his bank details stay as they are. */
  @Field(() => PurchaseBankInput, { nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => PurchaseBankInput)
  bank?: PurchaseBankInput | null;

  @Field(() => [Int])
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  countryIds!: number[];

  /** The person was told about the other supplier with this name. */
  @Field({ nullable: true }) @IsOptional() @IsBoolean() sameName?: boolean;
}

@ArgsType()
export class PurchaseSuppliersArgs extends AdminListArgs {
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  countryId?: number;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(CURRENCY)
  currency?: string;
  /** `owed` = we still owe him. */
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  owed?: boolean;
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

@ArgsType()
export class PurchaseProductsArgs extends AdminListArgs {
  @Field(() => PurchaseSkuKind, { nullable: true })
  @IsOptional()
  @IsEnum(PurchaseSkuKind)
  type?: PurchaseSkuKind;

  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  categoryIds?: number[];

  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z]{2}$/)
  countryCode?: string;

  /** Has a suggested price. */
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  priced?: boolean;
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  inStock?: boolean;
  /** Priced for this supplier, or for any. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  supplierId?: number;
  /** Every product stays, its price is the one this supplier gives. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  priceFor?: number;
}

@InputType()
export class PurchasePriceInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() supplierId?:
    number | null;
  /** 1 = the normal price, more = a buying offer from that many pieces up. */
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  minQty = 1;

  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @Matches(PRICE, { message: PRICE_TEXT })
  buying?: string | null;
  @Field() @Matches(CURRENCY) buyingCurrency!: string;

  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @Matches(PRICE, { message: PRICE_TEXT })
  selling?: string | null;
  @Field() @Matches(CURRENCY) sellingCurrency!: string;
}

/** From `minQty` pieces up, one piece sells for `selling`. */
@InputType()
export class PurchaseOfferInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field(() => Int) @IsInt() @Min(2) @Max(MAX_QTY) minQty!: number;
  @Field() @Matches(PRICE, { message: PRICE_TEXT }) selling!: string;
  @Field() @Matches(CURRENCY) sellingCurrency!: string;
}

/** The pricing pop-up's Save: only what was added, changed or removed. */
@InputType()
export class SavePurchasePricingInput {
  @Field(() => Int) @IsInt() productId!: number;

  @Field(() => [PurchasePriceInput])
  @IsArray()
  @ArrayMaxSize(MAX_BULK)
  @ValidateNested({ each: true })
  @Type(() => PurchasePriceInput)
  prices!: PurchasePriceInput[];
  @Field(() => [Int])
  @IsArray()
  @ArrayMaxSize(MAX_BULK)
  @IsInt({ each: true })
  removedPrices!: number[];

  @Field(() => [PurchaseOfferInput])
  @IsArray()
  @ArrayMaxSize(MAX_BULK)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOfferInput)
  offers!: PurchaseOfferInput[];
  @Field(() => [Int])
  @IsArray()
  @ArrayMaxSize(MAX_BULK)
  @IsInt({ each: true })
  removedOffers!: number[];
}

// ── Orders ──────────────────────────────────────────────────────────────────

@InputType()
export class PurchaseOrderInfoInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() supplierId?:
    number | null;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(CURRENCY)
  currencyCode?: string | null;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() fromCountryId?:
    number | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @MaxLength(120)
  fromCity?: string | null;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() toCountryId?:
    number | null;
  @Field(() => PurchaseTransport, { nullable: true })
  @IsOptional()
  @IsEnum(PurchaseTransport)
  transport?: PurchaseTransport | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @IsISO8601({ strict: true }, { message: DATE_TEXT })
  @MaxLength(10, { message: DATE_TEXT })
  deadline?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @MaxLength(1000)
  note?: string | null;
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(5)
  @Matches(/^\d{5}$/, { each: true, message: 'Each code is exactly 5 digits.' })
  codes?: string[] | null;
}

/** One product line: its SKU, how many and both prices. */
@InputType()
export class PurchaseLineInput {
  @Field(() => ID) @IsNumberString() skuId!: string;
  @Field(() => Int)
  @IsInt({ message: QTY_TEXT })
  @Min(1, { message: QTY_TEXT })
  @Max(MAX_QTY, { message: QTY_TEXT })
  qty!: number;
  @Field() @Matches(PRICE, { message: PRICE_TEXT }) buying!: string;
  @Field() @Matches(CURRENCY) buyingCurrency!: string;
  @Field() @Matches(PRICE, { message: PRICE_TEXT }) selling!: string;
  @Field() @Matches(CURRENCY) sellingCurrency!: string;
  @Field({ defaultValue: '0' })
  @Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, {
    message: 'VAT is a number from 0 to 100.',
  })
  taxPercent!: string;
}

@InputType()
export class CreatePurchaseOrderInput extends PurchaseOrderInfoInput {
  @Field() @IsString() @IsNotEmpty() @MaxLength(64) idemKey!: string;
  /** Products picked before the order exists. Saved with it or not at all. */
  @Field(() => [PurchaseLineInput], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineInput)
  items?: PurchaseLineInput[];
}

@InputType()
export class UpdatePurchaseOrderInput extends PurchaseOrderInfoInput {
  @Field(() => ID) @IsNumberString() id!: string;
  /** Needed to change the supplier or currency of a locked order. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(['update'], { message: CHOICE_TEXT })
  totals?: 'update' | null;
}

@InputType()
export class SavePurchaseItemInput extends PurchaseLineInput {
  /** Empty = add a line. */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  id?: string;
  @Field(() => ID) @IsNumberString() orderId!: string;
  /** A corrected number of received units, never higher than it was. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_QTY)
  receivedQty?: number | null;
  /** Needed once the order is locked. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(TOTALS_CHOICES, { message: CHOICE_TEXT })
  totals?: (typeof TOTALS_CHOICES)[number] | null;
}

/** A field left out stays as it is; NULL goes back to the automatic number. */
@InputType()
export class SetPurchaseTotalsInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @Matches(MONEY, { message: MONEY_TEXT })
  selling?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @Matches(MONEY, { message: MONEY_TEXT })
  buying?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @Matches(MONEY, { message: MONEY_TEXT })
  deliveryFees?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @Matches(MONEY, { message: MONEY_TEXT })
  tax?: string | null;
  /** Needed once the order is locked. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(['update'], { message: CHOICE_TEXT })
  totals?: 'update' | null;
}

export const DEADLINE_FILTERS = ['overdue', 'soon', 'none'] as const;
export const RECEIVING_FILTERS = ['any', 'none', 'partial', 'full'] as const;
export const DATE_FIELDS = [
  'created',
  'finished',
  'updated',
  'deadline',
] as const;

@ArgsType()
export class PurchaseOrdersArgs extends AdminListArgs {
  @Field(() => [PurchaseOrderStatus], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(6)
  @IsEnum(PurchaseOrderStatus, { each: true })
  statuses?: PurchaseOrderStatus[];

  @Field(() => [PurchasePaymentState], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(3)
  @IsEnum(PurchasePaymentState, { each: true })
  payments?: PurchasePaymentState[];

  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  supplierIds?: number[];

  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  productIds?: number[];

  @Field(() => PurchaseSkuKind, { nullable: true })
  @IsOptional()
  @IsEnum(PurchaseSkuKind)
  type?: PurchaseSkuKind;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  fromCountryId?: number;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  toCountryId?: number;
  @Field(() => PurchaseTransport, { nullable: true })
  @IsOptional()
  @IsEnum(PurchaseTransport)
  transport?: PurchaseTransport;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(CURRENCY)
  currency?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(DEADLINE_FILTERS)
  deadline?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(RECEIVING_FILTERS)
  receiving?: string;
  /** Finished orders with received units nobody added to stock. */
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  notInStock?: boolean;

  /** Which date the date window reads. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(DATE_FIELDS)
  dateField?: string;
  /** Only orders that count in the wallet: payment set, not pending or cancelled. */
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  wallet?: boolean;
}

// ── Payments and receiving ──────────────────────────────────────────────────

@InputType()
export class PurchaseFileInput {
  @Field()
  @Matches(/^\/uploads\/purchase-files\/[a-f0-9-]{36}\.(jpg|png|webp|pdf)$/)
  url!: string;
  @Field() @trim @IsString() @IsNotEmpty() @MaxLength(255) name!: string;
}

@InputType()
export class AddPurchasePaymentInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  /** Left out = all that is left to pay. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(MONEY, { message: MONEY_TEXT })
  amount?: string | null;
  @Field(() => Date, { nullable: true })
  @IsOptional()
  @IsDate()
  paidAt?: Date | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @MaxLength(100)
  reference?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @MaxLength(255)
  note?: string | null;
  @Field(() => [PurchaseFileInput], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PurchaseFileInput)
  files?: PurchaseFileInput[] | null;
  @Field() @IsString() @IsNotEmpty() @MaxLength(64) idemKey!: string;
}

/** The order filters pick the ORDERS; the payments are theirs. `ids` are payments. */
@ArgsType()
export class PurchasePaymentsArgs extends PurchaseOrdersArgs {
  @Field(() => PurchasePaymentKind, { nullable: true })
  @IsOptional()
  @IsEnum(PurchasePaymentKind)
  kind?: PurchasePaymentKind;
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  voided?: boolean;
}

@InputType()
export class PurchaseReceiveLineInput {
  @Field(() => ID) @IsNumberString() itemId!: string;
  @Field(() => Int) @IsInt() @Min(0) @Max(MAX_QTY) qty!: number;
}

@InputType()
export class ReceivePurchaseGoodsInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  /** Left out = everything still missing. */
  @Field(() => [PurchaseReceiveLineInput], { nullable: true })
  @IsOptional()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => PurchaseReceiveLineInput)
  lines?: PurchaseReceiveLineInput[] | null;
  @Field(() => Date, { nullable: true })
  @IsOptional()
  @IsDate()
  receivedAt?: Date | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @MaxLength(255)
  note?: string | null;
  @Field() @IsString() @IsNotEmpty() @MaxLength(64) idemKey!: string;
}

// ── Stock ───────────────────────────────────────────────────────────────────

@InputType()
export class PurchaseStockLineInput {
  @Field(() => ID) @IsNumberString() itemId!: string;
  /** The waiting number the person was looking at; refused when it moved. */
  @Field(() => Int) @IsInt() @Min(0) pendingSeen!: number;
}

export const RESET_TYPES = [
  'supplier_payment',
  'received_goods',
  'products',
  'full',
] as const;
export type PurchaseResetType = (typeof RESET_TYPES)[number];

export const BULK_ACTIONS = [
  'status',
  'credit',
  'pay_rest',
  'receive_all',
  'deadline',
  'supplier',
  'reset',
  'delete',
] as const;

@InputType()
export class BulkPurchaseOrdersInput {
  @Field(() => [ID])
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK)
  @IsNumberString({}, { each: true })
  ids!: string[];
  @Field(() => String)
  @IsIn(BULK_ACTIONS)
  action!: (typeof BULK_ACTIONS)[number];
  @Field(() => PurchaseOrderStatus, { nullable: true })
  @IsOptional()
  @IsEnum(PurchaseOrderStatus)
  status?: PurchaseOrderStatus;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @IsISO8601({ strict: true }, { message: DATE_TEXT })
  @MaxLength(10, { message: DATE_TEXT })
  deadline?: string | null;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  supplierId?: number;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(RESET_TYPES)
  resetType?: PurchaseResetType;
  /** Delete: what happens to the money. Supplier: needed for locked orders. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(TOTALS_CHOICES, { message: CHOICE_TEXT })
  totals?: (typeof TOTALS_CHOICES)[number] | null;
  /** One key per click: a retry cannot pay or receive twice. */
  @Field() @IsString() @IsNotEmpty() @MaxLength(40) idemKey!: string;
}

// ── Wallet, analytics, exports ──────────────────────────────────────────────

/** Only the date window and the search of `AdminListArgs` are read here. */
@ArgsType()
export class PurchaseMoneyArgs extends AdminListArgs {
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  supplierId?: number;
  /** The filter can pick several. */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  supplierIds?: number[];
  /** Show everything in this currency. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(CURRENCY)
  currency?: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  countryId?: number;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  toCountryId?: number;
  @Field(() => [PurchaseOrderStatus], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(6)
  @IsEnum(PurchaseOrderStatus, { each: true })
  statuses?: PurchaseOrderStatus[];
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  productId?: number;
  /** Which date the date window reads. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(DATE_FIELDS)
  dateField?: string;
}

/** Products Health: the page's filters, and the table's own. */
@ArgsType()
export class PurchaseHealthArgs extends PurchaseMoneyArgs {
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  productSearch?: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  categoryId?: number;
  /** Only products at or under this margin, in percent. */
  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(-1_000_000)
  @Max(100)
  maxMargin?: number;
}

/** The wallet: every filter of the orders list, and the currency to show it in. */
@ArgsType()
export class PurchaseWalletArgs extends PurchaseOrdersArgs {
  /** One supplier's own wallet; its files are his copy. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  supplierId?: number;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(CURRENCY)
  showIn?: string;
}

export const EXPORT_FORMATS = ['pdf', 'xlsx'] as const;
export type PurchaseExportFormat = (typeof EXPORT_FORMATS)[number];

// The format belongs to the class: beside it, as its own @Args('format'), the
// validation pipe refuses the whole call as an unknown property.
@ArgsType()
export class PurchaseSuppliersExportArgs extends PurchaseSuppliersArgs {
  @Field(() => String) @IsIn(EXPORT_FORMATS) format!: PurchaseExportFormat;
}

@ArgsType()
export class PurchaseProductsExportArgs extends PurchaseProductsArgs {
  @Field(() => String) @IsIn(EXPORT_FORMATS) format!: PurchaseExportFormat;
}

@ArgsType()
export class PurchaseOrdersExportArgs extends PurchaseOrdersArgs {
  @Field(() => String) @IsIn(EXPORT_FORMATS) format!: PurchaseExportFormat;
}

@ArgsType()
export class PurchaseWalletExportArgs extends PurchaseWalletArgs {
  @Field(() => String) @IsIn(EXPORT_FORMATS) format!: PurchaseExportFormat;
}

@ArgsType()
export class PurchaseMoneyExportArgs extends PurchaseMoneyArgs {
  @Field(() => String) @IsIn(EXPORT_FORMATS) format!: PurchaseExportFormat;
}

@InputType()
export class PurchaseManifestLineInput {
  @Field(() => ID) @IsNumberString() itemId!: string;
  @Field(() => Int) @IsInt() @Min(0) @Max(MAX_QTY) qty!: number;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_QTY)
  cartons?: number | null;
  /** Printed as received. Empty = the receiver writes it by hand. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_QTY)
  received?: number | null;
}

@InputType()
export class PurchaseManifestInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @MaxLength(160)
  courier?: string | null;
  @Field(() => String, { nullable: true })
  @blankToNull
  @IsOptional()
  @MaxLength(160)
  client?: string | null;
  /** For this paper only. Left out = the order's codes. */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(50)
  @MaxLength(64, { each: true })
  codes?: string[] | null;
  @Field(() => [PurchaseManifestLineInput])
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => PurchaseManifestLineInput)
  lines!: PurchaseManifestLineInput[];
}
