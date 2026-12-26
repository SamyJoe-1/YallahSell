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
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  BANK_FIELDS_MAX,
  BANK_FIELD_KEY_MAX,
  BANK_FIELD_VALUE_MAX,
} from './bank-fields';
import { WORLD_COUNTRIES } from './world-countries';
import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';

/**
 * Finance → Invoices & Bank Accounts (046).
 *
 * An "invoice" is not a stored document here — it is the LIVE negative
 * `wallet_rollup.withdrawn_base` of a merchant who owes the platform (a
 * services-only merchant never earns; every settled order is a fee against
 * him). The rows below describe that state and the payments recorded against
 * it. Every money field is a STRING to the DECIMAL column — never a Float.
 */

export enum InvoicePaymentStatusGql {
  pending = 'pending',
  approved = 'approved',
  rejected = 'rejected',
}
registerEnumType(InvoicePaymentStatusGql, { name: 'InvoicePaymentStatus' });

export enum InvoicePaymentSourceGql {
  admin = 'admin',
  merchant = 'merchant',
}
registerEnumType(InvoicePaymentSourceGql, { name: 'InvoicePaymentSource' });

export enum InvoiceDecision {
  approve = 'approve',
  reject = 'reject',
}
registerEnumType(InvoiceDecision, { name: 'InvoiceDecision' });

/**
 * 052 — which side of a merchant's balance a request settles.
 *   invoice     his balance is NEGATIVE, he owes the platform, he pays it down.
 *   withdrawal  his balance is POSITIVE, the platform owes him, he draws it.
 */
export enum InvoiceDirectionGql {
  invoice = 'invoice',
  withdrawal = 'withdrawal',
}
registerEnumType(InvoiceDirectionGql, { name: 'InvoiceDirection' });

// ── Rows ────────────────────────────────────────────────────────────────────

@ObjectType()
export class InvoicePaymentModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) userId!: string;
  /** `#123 johndoe` / `#123` — gated by `users.viewPii`. Null on the self feed. */
  @Field(() => String, { nullable: true }) userLabel!: string | null;

  /** 052 — `invoice` (he pays us) or `withdrawal` (we pay him). */
  @Field(() => InvoiceDirectionGql) direction!: InvoiceDirectionGql;

  @Field(() => ID, { nullable: true }) bankAccountId!: string | null;
  /** Frozen at create — survives the account being edited or deleted. */
  @Field(() => String, { nullable: true }) bankLabel!: string | null;

  /** What was paid, in `currencyCode` (the invoice currency). */
  @Field() amountSrc!: string;
  @Field() currencyCode!: string;
  /** The same money in USD — the figure that moved the wallet. */
  @Field() amountBase!: string;

  @Field(() => String, { nullable: true }) proofUrl!: string | null;
  @Field(() => InvoicePaymentStatusGql) status!: InvoicePaymentStatusGql;
  @Field(() => InvoicePaymentSourceGql) source!: InvoicePaymentSourceGql;

  @Field(() => String, { nullable: true }) note!: string | null;
  @Field(() => String, { nullable: true }) decidedByLabel!: string | null;
  @Field(() => Date, { nullable: true }) decidedAt!: Date | null;
  @Field(() => Date) createdAt!: Date;
}

@ObjectType()
export class MerchantInvoiceModel {
  @Field(() => ID) userId!: string;
  @Field(() => String, { nullable: true }) userLabel!: string | null;

  /**
   * 052 — `invoice` when the balance is below zero (he owes us), `withdrawal`
   * when it is above zero (we owe him). The Wallets table shows both.
   */
  @Field(() => InvoiceDirectionGql) direction!: InvoiceDirectionGql;

  /** The merchant's PRIMARY bank account, or null if he has none set. */
  @Field(() => ID, { nullable: true }) bankAccountId!: string | null;
  @Field(() => String, { nullable: true }) bankLabel!: string | null;

  /**
   * The balance magnitude in the wallet currency (single local currency, else
   * USD), minus the hold (143) — never negative; `direction` says which way it
   * points.
   */
  @Field() amountSrc!: string;
  @Field() currencyCode!: string;
  /** The same figure in USD. The authority. */
  @Field() amountBase!: string;
  /** `amountBase` with its sign (negative = invoice). */
  @Field() balanceBase!: string;

  /** The merchant's open request, if one is awaiting a decision. */
  @Field(() => InvoicePaymentModel, { nullable: true })
  openRequest!: InvoicePaymentModel | null;
}

@ObjectType()
export class MyInvoiceModel {
  /** 052 — `invoice` or `withdrawal`; the caller's balance sign. */
  @Field(() => InvoiceDirectionGql) direction!: InvoiceDirectionGql;
  @Field() amountSrc!: string;
  @Field() currencyCode!: string;
  @Field() amountBase!: string;
  /**
   * Local-per-USD rate `prepare()` divides by ('1' for USD). Lets the dialog
   * show the exact USD that will be recorded. Nullable for older clients.
   */
  @Field(() => String, { nullable: true }) blendedRate?: string | null;
  /** 143 — held by staff, in `currencyCode`; `amountSrc` is already without it. */
  @Field(() => String, { nullable: true }) holdSrc?: string | null;
  /** 144 — staff's comment on the hold. */
  @Field(() => String, { nullable: true }) holdNote?: string | null;
  /** Smallest withdrawal he may request, in `currencyCode` and in USD. */
  @Field(() => String, { nullable: true }) minSrc?: string | null;
  @Field(() => String, { nullable: true }) minBase?: string | null;
  @Field(() => InvoicePaymentModel, { nullable: true })
  openRequest!: InvoicePaymentModel | null;
}

/** 133 — one user-named detail of a bank account. */
@ObjectType()
export class BankFieldModel {
  @Field() key!: string;
  @Field() value!: string;
}

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

@InputType()
export class BankFieldInput {
  @Field()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Every detail needs a name.' })
  @MaxLength(BANK_FIELD_KEY_MAX)
  key!: string;

  @Field()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Every detail needs a value.' })
  @MaxLength(BANK_FIELD_VALUE_MAX)
  value!: string;
}

@ObjectType()
export class BankAccountModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) userId!: string;
  @Field(() => String, { nullable: true }) userLabel!: string | null;
  @Field() bankName!: string;
  /** 133 — ordered details; the first one is the headline. */
  @Field(() => [BankFieldModel]) fields!: BankFieldModel[];
  @Field(() => String, { nullable: true }) holderName!: string | null;
  @Field(() => String, { nullable: true }) countryName!: string | null;
  @Field(() => String, { nullable: true }) countryCode!: string | null;
  @Field() isPrimary!: boolean;
  @Field(() => Date) createdAt!: Date;
}

/** Compact form for the payment modal's picker. */
@ObjectType()
export class BankAccountOptionModel {
  @Field(() => ID) id!: string;
  @Field() label!: string;
  @Field() isPrimary!: boolean;
}

// ── Pages ───────────────────────────────────────────────────────────────────

@ObjectType()
export class MerchantInvoicePageModel {
  @Field(() => [MerchantInvoiceModel]) rows!: MerchantInvoiceModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType()
export class InvoicePaymentPageModel {
  @Field(() => [InvoicePaymentModel]) rows!: InvoicePaymentModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType()
export class BankAccountPageModel {
  @Field(() => [BankAccountModel]) rows!: BankAccountModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Args ────────────────────────────────────────────────────────────────────

@ArgsType()
export class InvoiceListArgs extends AdminListArgs {}

@ArgsType()
export class InvoicePaymentListArgs extends AdminListArgs {
  /** Admin only — a filter. On the self feed it is forced to the caller. */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  userId?: string;

  @Field(() => InvoicePaymentStatusGql, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(InvoicePaymentStatusGql))
  status?: InvoicePaymentStatusGql;

  /** 052 — narrow the history to one side of the balance. */
  @Field(() => InvoiceDirectionGql, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(InvoiceDirectionGql))
  direction?: InvoiceDirectionGql;
}

@ArgsType()
export class BankAccountListArgs extends AdminListArgs {
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  userId?: string;
}

// ── Inputs ──────────────────────────────────────────────────────────────────

/** Money as a positive decimal, up to 2 dp — matches the DECIMAL(14,2) column. */
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

@InputType()
export class RecordInvoicePaymentInput {
  /** The merchant being paid. Required — this is the admin door. */
  @Field(() => ID) @IsString() @MaxLength(20) userId!: string;

  /** In the invoice currency. The client fills this from the row's `amountSrc`. */
  @Field()
  @IsString()
  @Matches(MONEY, { message: 'amount must be like 1200.00' })
  amountSrc!: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bankAccountId?: string;

  /** `/uploads/invoice-proofs/…` from `uploadInvoiceProof`. Optional. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  proofPath?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/**
 * A merchant-submitted request — an invoice payment OR a withdrawal (052). The
 * resolver picks the direction; the shape is identical. `proofPath` is
 * required for an INVOICE payment (his transfer receipt — enforced in
 * `InvoicesWriteService.requestPayment`) and NOT for a withdrawal: when he draws
 * his own money it is the platform that pays, so the receipt is the platform's
 * to attach (admin `Record*` input, optional).
 */
@InputType()
export class RequestInvoicePaymentInput {
  @Field()
  @IsString()
  @Matches(MONEY, { message: 'amount must be like 1200.00' })
  amountSrc!: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bankAccountId?: string;

  /** `/uploads/invoice-proofs/…` from `uploadInvoiceProof`. Invoice payments only. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  proofPath?: string | null;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

@InputType()
export class DecideInvoicePaymentInput {
  @Field(() => ID) @IsString() @MaxLength(20) id!: string;
  @Field(() => InvoiceDecision)
  @IsIn(Object.values(InvoiceDecision))
  decision!: InvoiceDecision;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
  /**
   * The SENDER's transfer receipt. Whoever sends the money attaches it: on
   * approving a withdrawal that is the platform (optional); an invoice
   * payment already carries the merchant's own proof from the request.
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  proofPath?: string | null;
}

/**
 * Edit an approved payment (clone + replace, within 7 days). Every field is the
 * NEW value; `reason` is mandatory and lands on the audit trail.
 */
@InputType()
export class EditInvoicePaymentInput {
  @Field(() => ID) @IsString() @MaxLength(20) id!: string;

  @Field()
  @IsString()
  @Matches(MONEY, { message: 'amount must be like 1200.00' })
  amountSrc!: string;

  /** `withdrawal` or `invoice`. Absent = keep the original side. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(['withdrawal', 'invoice'])
  direction?: string | null;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bankAccountId?: string | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  proofPath?: string | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string | null;

  /** Why the original was wrong. Required, 3+ chars. */
  @Field()
  @IsString()
  @MaxLength(300)
  reason!: string;
}

@InputType()
export class BankAccountInput {
  /** Absent = create. */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  id?: string;

  /**
   * The owner. Required on the ADMIN door; ignored on the merchant door (forced
   * to the caller). A merchant passing someone else's id is refused server-side.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  userId?: string;

  @Field() @IsString() @MaxLength(160) bankName!: string;
  /** 133 — ordered details, saved exactly in this order. */
  @Field(() => [BankFieldInput])
  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one account detail.' })
  @ArrayMaxSize(BANK_FIELDS_MAX)
  @ValidateNested({ each: true })
  @Type(() => BankFieldInput)
  fields!: BankFieldInput[];
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  holderName?: string;
  /** ISO-3166 alpha-2 from the world list (075) — not a `countries` id. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @IsIn([...WORLD_COUNTRIES.keys()])
  countryCode?: string | null;
  @Field({ defaultValue: false })
  @IsOptional()
  @IsBoolean()
  isPrimary!: boolean;
}
