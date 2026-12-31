import {
  ArgsType,
  Field,
  ID,
  Int,
  ObjectType,
  OmitType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  Matches,
} from 'class-validator';
import {
  WalletDispatchedRowModel,
  WalletDispatchedTotalModel,
  WalletTxnListArgs,
} from '../wallet/wallet.models';
import { COMPANY_FEE_OPTIONS } from './company-wallet.fees';

/** The merchant wallet's own filters, plus Merchant and Fees. */
@ArgsType()
export class CompanyWalletArgs extends OmitType(
  WalletTxnListArgs,
  [
    'userId',
    'kind',
    'orderRef',
    'currencyCode',
    'minAmount',
    'maxAmount',
  ] as const,
  ArgsType,
) {
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @Matches(/^\d{1,18}$/, { each: true })
  merchantIds?: string[];

  /** Only orders that have at least one of these, and only their amounts. */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(COMPANY_FEE_OPTIONS.length)
  @IsIn(COMPANY_FEE_OPTIONS.map((f) => f.key), { each: true })
  feeKeys?: string[];

  /**
   * Set Currency: show every amount in this one. Display only. An amount already
   * in it stays as it is; the rest go through the order's own USD value and
   * today's rate.
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  showIn?: string;
}

/** One card: local money when everything behind it is one currency, else USD. */
@ObjectType('CompanyWalletCard')
export class CompanyWalletCardModel {
  @Field() base!: string;
  @Field() amount!: string;
  @Field() currency!: string;
}

@ObjectType('CompanyWalletTotal')
export class CompanyWalletTotalModel {
  @Field() currencyCode!: string;
  @Field() cod!: string;
  @Field() fees!: string;
}

@ObjectType('CompanyWalletSummary')
export class CompanyWalletSummaryModel {
  @Field(() => CompanyWalletCardModel) orders!: CompanyWalletCardModel;
  @Field(() => CompanyWalletCardModel) fees!: CompanyWalletCardModel;
  @Field(() => CompanyWalletCardModel) withdrawn!: CompanyWalletCardModel;
  /** The table footer: the same money as the cards, per currency. */
  @Field(() => [CompanyWalletTotalModel]) totals!: CompanyWalletTotalModel[];
}

@ObjectType('CompanyWalletFeeOption')
export class CompanyWalletFeeOptionModel {
  @Field() key!: string;
  @Field() label!: string;
  @Field(() => String, { nullable: true }) labelKey!: string | null;
}

@ObjectType('CompanyWalletDispatchedRow')
export class CompanyWalletDispatchedRowModel extends WalletDispatchedRowModel {
  @Field() merchantLabel!: string;
}

@ObjectType('CompanyWalletDispatched')
export class CompanyWalletDispatchedModel {
  /** The newest ones only (`DISPATCHED_ROWS`); the totals cover every order. */
  @Field(() => [CompanyWalletDispatchedRowModel])
  rows!: CompanyWalletDispatchedRowModel[];
  @Field(() => [WalletDispatchedTotalModel])
  totals!: WalletDispatchedTotalModel[];
  @Field(() => Int) count!: number;
}
