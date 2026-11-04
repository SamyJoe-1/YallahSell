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
  IsBoolean,
  IsEmail,
  Matches,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageInfoModel } from '../admin/admin.models';

/** 103 — blocked phones, abuse reports. GraphQL shapes only. */

export const ABUSE_REASONS = [
  'phishing',
  'counterfeit',
  'scam',
  'illegal',
  'other',
] as const;
export type AbuseReason = (typeof ABUSE_REASONS)[number];

export enum StoreAbuseStatusGql {
  open = 'open',
  closed = 'closed',
}
registerEnumType(StoreAbuseStatusGql, { name: 'StoreAbuseStatus' });

/* ── blocked phones ──────────────────────────────────────────────────────── */

@ObjectType('BlockedPhone')
export class BlockedPhoneModel {
  @Field(() => ID) id!: string;
  /** Null = platform-wide (staff). */
  @Field(() => String, { nullable: true }) merchantId?: string | null;
  @Field() phone!: string;
  @Field(() => String, { nullable: true }) reason?: string | null;
  @Field() createdAt!: string;
}

@ObjectType('BlockedPhoneList')
export class BlockedPhoneListModel {
  @Field(() => [BlockedPhoneModel]) rows!: BlockedPhoneModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ArgsType()
export class BlockedPhoneArgs {
  /** Staff: whose list. Ignored for merchants (always their own). */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
  /** Staff: the platform-wide list instead. */
  @Field({ defaultValue: false }) @IsBoolean() platform: boolean = false;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  search?: string;
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(10_000)
  page: number = 1;
  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  perPage: number = 25;
}

@InputType('BlockPhoneInput')
export class BlockPhoneInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
  @Field({ defaultValue: false }) @IsBoolean() platform: boolean = false;
  @Field() @IsString() @MaxLength(6) phoneCode!: string;
  @Field() @IsString() @MinLength(4) @MaxLength(32) phone!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

/* ── abuse reports ───────────────────────────────────────────────────────── */

@InputType('ReportStoreInput')
export class ReportStoreInput {
  @Field() @IsString() @MaxLength(60) storeSlug!: string;
  @Field() @IsIn(ABUSE_REASONS) reason!: AbuseReason;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  contact?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  captchaToken?: string;

  /** 104 — browser identity from our storefront (abuse engine). */
  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9-]{16,64}$/)
  deviceId?: string;

  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[a-f0-9]{16,64}$/)
  fingerprint?: string;
}

@ObjectType('StoreAbuseReport')
export class StoreAbuseReportModel {
  @Field(() => ID) id!: string;
  @Field() storeSlug!: string;
  @Field() storeName!: string;
  @Field() merchantId!: string;
  @Field() reason!: string;
  @Field(() => String, { nullable: true }) details?: string | null;
  @Field(() => String, { nullable: true }) contact?: string | null;
  @Field(() => StoreAbuseStatusGql) status!: StoreAbuseStatusGql;
  @Field() createdAt!: string;
}

@ObjectType('StoreAbuseReportList')
export class StoreAbuseReportListModel {
  @Field(() => [StoreAbuseReportModel]) rows!: StoreAbuseReportModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ArgsType()
export class StoreAbuseReportArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
  @Field(() => StoreAbuseStatusGql, { nullable: true })
  @IsOptional()
  status?: StoreAbuseStatusGql;
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(10_000)
  page: number = 1;
  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  perPage: number = 25;
}

/* ── 104 — automatic abuse blocks ────────────────────────────────────────── */

@ObjectType('AbuseBlock')
export class AbuseBlockModel {
  @Field(() => ID) id!: string;
  /** phone | device | fp | ip */
  @Field() kind!: string;
  @Field() value!: string;
  /** block (refused) | challenge (must pass Turnstile) */
  @Field() mode!: string;
  /** phone_daily | ip_burst */
  @Field() reason!: string;
  @Field(() => Int) strike!: number;
  /** Null = permanent. */
  @Field(() => String, { nullable: true }) until?: string | null;
  /** Null = platform-wide. */
  @Field(() => String, { nullable: true }) merchantId?: string | null;
  @Field() createdAt!: string;
}

@ObjectType('AbuseBlockList')
export class AbuseBlockListModel {
  @Field(() => [AbuseBlockModel]) rows!: AbuseBlockModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ArgsType()
export class AbuseBlockArgs {
  /** Staff: one merchant's store. Ignored for merchants (always their own). */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
  /** Staff: every active block on the platform. */
  @Field({ defaultValue: false }) @IsBoolean() all: boolean = false;
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(10_000)
  page: number = 1;
  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  perPage: number = 25;
}
