import {
  Field,
  ID,
  InputType,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AppException } from '../common/errors/app.exception';
import { Prisma } from '../prisma/catalog/generated';

/**
 * Manual transactions (141): staff add money to a wallet or take it off, from
 * /transactions. The merchant and the trader wallet each write their own row in
 * their own table; only the form's shape and its maths are shared, here.
 */

export enum ManualTxnTypeGql {
  compensate = 'compensate',
  deduct = 'deduct',
}
registerEnumType(ManualTxnTypeGql, {
  name: 'ManualTxnType',
  description:
    'compensate = raises the available balance; deduct = lowers it (it may go below zero: they owe us).',
});

export const MANUAL_KINDS = ['compensate', 'deduct'] as const;

export const isManualKind = (kind: string): boolean =>
  (MANUAL_KINDS as readonly string[]).includes(kind);

export const manualLabel = (kind: string): string =>
  kind === 'compensate' ? 'Compensation' : 'Deduction';

/** One line of the free details list. */
@ObjectType('WalletTxnExtraDetail')
export class TxnDetailModel {
  @Field() key!: string;
  @Field() value!: string;
}

@InputType('WalletTxnExtraDetailInput')
export class TxnDetailInput {
  @Field()
  @Transform(({ value }) => trimmed(value))
  @IsString()
  @MinLength(1, { message: 'Every detail needs a name.' })
  @MaxLength(100)
  key!: string;

  @Field()
  @Transform(({ value }) => trimmed(value))
  @IsString()
  @MinLength(1, { message: 'Every detail needs a value.' })
  @MaxLength(500)
  value!: string;
}

@InputType({ isAbstract: true })
abstract class ManualTxnInput {
  @Field(() => ManualTxnTypeGql)
  @IsEnum(ManualTxnTypeGql)
  type!: ManualTxnTypeGql;

  /** Always positive, in `currencyCode`; `type` decides the sign. */
  @Field()
  @Matches(/^(?!0+(\.0+)?$)\d{1,10}(\.\d{1,2})?$/, {
    message: 'Enter an amount above zero, like 10 or 10.50.',
  })
  amount!: string;

  @Field() @Matches(/^[A-Z]{3}$/) currencyCode!: string;

  @Field(() => [TxnDetailInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => TxnDetailInput)
  details?: TxnDetailInput[] | null;

  /** `/uploads/invoice-proofs/…` as returned by `uploadInvoiceProof`. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @MaxLength(500)
  @Matches(/^\/uploads\/invoice-proofs\/[A-Za-z0-9._-]+$/, {
    message: 'Invalid attachment path.',
  })
  proofPath?: string | null;

  /** Generated once per form; a retry with the same key never counts twice. */
  @Field() @Matches(/^[A-Za-z0-9-]{8,64}$/) idemKey!: string;
}

@InputType()
export class CreateManualWalletTxnInput extends ManualTxnInput {
  /** The merchant (or agency) whose wallet moves. */
  @Field(() => ID) @Matches(/^\d{1,18}$/) userId!: string;
}

@InputType()
export class CreateManualTraderTxnInput extends ManualTxnInput {
  @Field(() => ID) @Matches(/^\d{1,9}$/) traderId!: string;
}

/** A currency with a usable rate — the form's currency list. */
@ObjectType('WalletCurrency')
export class WalletCurrencyModel {
  @Field() code!: string;
  /** Units per 1 USD. */
  @Field() rate!: string;
}

/** Signed money of a manual transaction at `rate`. */
export function manualMoney(
  input: Pick<ManualTxnInput, 'type' | 'amount' | 'currencyCode'>,
  rate: Prisma.Decimal | undefined,
): { grossSrc: Prisma.Decimal; grossBase: Prisma.Decimal } {
  if (!rate) {
    throw AppException.validation(
      `There is no exchange rate for ${input.currencyCode}.`,
    );
  }
  const src = new Prisma.Decimal(input.amount);
  const base = src.div(rate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  if (base.isZero()) {
    throw AppException.validation(
      'This amount is worth less than one US cent. Enter a bigger one.',
    );
  }
  return input.type === ManualTxnTypeGql.deduct
    ? { grossSrc: src.negated(), grossBase: base.negated() }
    : { grossSrc: src, grossBase: base };
}

/** The same form sent twice returns the first row; a reused key is refused. */
export function assertSameManualTxn(
  first: {
    kind: string;
    currencyCode: string | null;
    grossSrc: Prisma.Decimal | null;
  },
  sameOwner: boolean,
  input: Pick<ManualTxnInput, 'type' | 'currencyCode'>,
  grossSrc: Prisma.Decimal,
): void {
  if (
    !sameOwner ||
    first.kind !== (input.type as string) ||
    first.currencyCode !== input.currencyCode ||
    !first.grossSrc?.eq(grossSrc)
  ) {
    throw AppException.conflict(
      'This request was already used for another transaction.',
    );
  }
}

/** The JSON column → the API list. Null for every row that has none. */
export const detailsOf = (json: unknown): TxnDetailModel[] | null =>
  Array.isArray(json) && json.length > 0 ? (json as TxnDetailModel[]) : null;

/** "Reason: lost parcel · Ref: 12" — for the export, statements and journal. */
export const detailsText = (json: unknown): string | null =>
  detailsOf(json)
    ?.map((d) => `${d.key}: ${d.value}`)
    .join(' · ') ?? null;

export const detailsJson = (
  details: TxnDetailInput[] | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.DbNull =>
  details?.length
    ? details.map(({ key, value }) => ({ key, value }))
    : Prisma.DbNull;

function trimmed(v: unknown): unknown {
  return typeof v === 'string' ? v.trim() : v;
}
