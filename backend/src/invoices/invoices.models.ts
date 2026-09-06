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
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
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

// ── Rows ────────────────────────────────────────────────────────────────────

@ObjectType()
export class InvoicePaymentModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) userId!: string;
  /** `#123 johndoe` / `#123` — gated by `users.viewPii`. Null on the self feed. */
  @Field(() => String, { nullable: true }) userLabel!: string | null;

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

  /** The merchant's PRIMARY bank account, or null if he has none set. */
  @Field(() => ID, { nullable: true }) bankAccountId!: string | null;
  @Field(() => String, { nullable: true }) bankLabel!: string | null;

  /** Outstanding, in the invoice currency (single local currency, else USD). */
  @Field() amountSrc!: string;
  @Field() currencyCode!: string;
  /** Outstanding in USD = -withdrawn_base. The authority. */
  @Field() amountBase!: string;

  /** The merchant's open "Pay" request, if one is awaiting a decision. */
  @Field(() => InvoicePaymentModel, { nullable: true })
  openRequest!: InvoicePaymentModel | null;
}

@ObjectType()
export class MyInvoiceModel {
  @Field() amountSrc!: string;
  @Field() currencyCode!: string;
  @Field() amountBase!: string;
  @Field(() => InvoicePaymentModel, { nullable: true })
  openRequest!: InvoicePaymentModel | null;
}

@ObjectType()
export class BankAccountModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) userId!: string;
  @Field(() => String, { nullable: true }) userLabel!: string | null;
  @Field() bankName!: string;
  /** Staff-facing. Redacted from a merchant-facing export. */
  @Field() accountNumber!: string;
  @Field(() => String, { nullable: true }) holderName!: string | null;
  @Field(() => Int, { nullable: true }) countryId!: number | null;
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
  @Field() @IsString() @MaxLength(64) accountNumber!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  holderName?: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  countryId?: number;
  @Field({ defaultValue: false }) isPrimary!: boolean;
}
