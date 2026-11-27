import { ArgsType, Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  Max,
  Min,
} from 'class-validator';
import { PageInfoModel } from '../admin/admin.models';

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT_RE = /^\d{1,12}(\.\d{1,2})?$/;

@ObjectType()
export class SubscriptionChargeModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) subscriptionId!: string;
  @Field() periodFrom!: string;
  @Field() periodTo!: string;
  @Field() amountSrc!: string;
  @Field() currencyCode!: string;
  @Field() amountBase!: string;
  /** due | submitted | paid | rejected | void */
  @Field() status!: string;
  @Field(() => String, { nullable: true }) payNote!: string | null;
  @Field(() => String, { nullable: true }) proofPath!: string | null;
  @Field(() => String, { nullable: true }) submittedAt!: string | null;
  @Field(() => String, { nullable: true }) decisionNote!: string | null;
  @Field(() => String, { nullable: true }) decidedAt!: string | null;
}

@ObjectType()
export class AgencySubscriptionModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) agencyId!: string;
  @Field(() => String, { nullable: true }) agencyLabel!: string | null;
  @Field() label!: string;
  /** monthly | yearly | manual */
  @Field() period!: string;
  @Field() amountSrc!: string;
  @Field() currencyCode!: string;
  @Field(() => Int) countryId!: number;
  @Field() amountBase!: string;
  @Field() startsAt!: string;
  @Field() expiresAt!: string;
  /** active | closed */
  @Field() status!: string;
  /** Clock-derived: computed per request, never cached (a stale "5 days left" is the one lie a cache must not tell). */
  @Field(() => Int) daysLeft!: number;
  @Field() expired!: boolean;
  @Field() canPay!: boolean;
  @Field(() => SubscriptionChargeModel, { nullable: true }) openCharge!: SubscriptionChargeModel | null;
  @Field(() => String, { nullable: true }) closeNote!: string | null;
}

@ObjectType()
export class AgencySubscriptionPage {
  @Field(() => [AgencySubscriptionModel]) rows!: AgencySubscriptionModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType()
export class SubscriptionChargePage {
  @Field(() => [SubscriptionChargeModel]) rows!: SubscriptionChargeModel[];
  @Field(() => Int) total!: number;
}

@ArgsType()
export class AgencySubscriptionsArgs {
  @Field(() => Int, { defaultValue: 1 }) @IsInt() @Min(1) page!: number;
  @Field(() => Int, { defaultValue: 25 }) @IsInt() @Min(1) @Max(100) perPage!: number;
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() @Matches(/^\d{1,18}$/) agencyId?: string;
  @Field({ nullable: true }) @IsOptional() @IsIn(['active', 'closed']) status?: string;
  /** Only subscriptions expiring within 7 days (or already expired). */
  @Field({ nullable: true }) @IsOptional() expiring?: boolean;
  /** Only subscriptions with a payment claim waiting for a decision. */
  @Field({ nullable: true }) @IsOptional() awaitingDecision?: boolean;
}

@InputType()
export class SaveAgencySubscriptionInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() @Matches(/^\d{1,18}$/) id?: string;
  @Field(() => ID) @IsString() @Matches(/^\d{1,18}$/) agencyId!: string;
  @Field() @IsString() @MinLength(2) @MaxLength(120) label!: string;
  @Field() @IsIn(['monthly', 'yearly', 'manual']) period!: string;
  /** Decimal string in the country's currency. Currency + rate are read server-side from the country. */
  @Field() @Matches(AMOUNT_RE, { message: 'Amount must be a positive number with up to 2 decimals.' }) amountSrc!: string;
  @Field(() => Int) @IsInt() @IsPositive() countryId!: number;
  @Field() @Matches(YMD_RE) startsAt!: string;
  /** Default = starts_at + one period. Required for a manual period. */
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(YMD_RE) expiresAt?: string | null;
}

@InputType()
export class DecideSubscriptionChargeInput {
  @Field(() => ID) @IsString() @Matches(/^\d{1,18}$/) chargeId!: string;
  @Field() approve!: boolean;
  @Field(() => String, { nullable: true }) @IsOptional() @IsString() @MaxLength(500) note?: string | null;
  /** Manual period only: the new expiry date. */
  @Field(() => String, { nullable: true }) @IsOptional() @Matches(YMD_RE) newExpiresAt?: string | null;
}

@InputType()
export class SubmitSubscriptionPaymentInput {
  @Field(() => String, { nullable: true }) @IsOptional() @IsString() @MaxLength(500) note?: string | null;
  /** `/uploads/invoice-proofs/…` as returned by `uploadInvoiceProof`. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(/^\/uploads\/invoice-proofs\/[A-Za-z0-9._-]+$/, { message: 'Invalid proof path.' })
  proofPath?: string | null;
}
