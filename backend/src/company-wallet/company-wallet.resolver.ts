import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ExportJobModel } from '../admin/admin.models';
import { OrdersService } from '../orders/orders.service';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { WalletCurrencyModel } from '../wallet/manual-txn';
import { WalletTxnPageModel } from '../wallet/wallet.models';
import { COMPANY_FEE_OPTIONS } from './company-wallet.fees';
import {
  CompanyWalletArgs,
  CompanyWalletDispatchedModel,
  CompanyWalletFeeOptionModel,
  CompanyWalletSummaryModel,
} from './company-wallet.models';
import { CompanyWalletFilesService } from './company-wallet.files';
import { CompanyWalletService } from './company-wallet.service';

/**
 * Yallahsell Wallet. Needs its own grant AND `wallet.viewAll`: the rows are
 * everybody's, and Details / Print open them through the existing wallet query.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class CompanyWalletResolver {
  constructor(
    private readonly service: CompanyWalletService,
    private readonly files: CompanyWalletFilesService,
    private readonly modules: ModuleRef,
  ) {}

  @Query(() => WalletTxnPageModel, {
    description:
      'Every merchant’s wallet transactions, with the fees as the company’s profit.',
  })
  @Permissions('wallet.company.view', 'wallet.viewAll')
  companyWalletTransactions(
    @Args() args: CompanyWalletArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<WalletTxnPageModel> {
    return this.service.list(args, me.id);
  }

  @Query(() => CompanyWalletSummaryModel, {
    description:
      'The three cards and the table footer, for the same filters as the table.',
  })
  @Permissions('wallet.company.view', 'wallet.viewAll')
  companyWalletSummary(
    @Args() args: CompanyWalletArgs,
  ): Promise<CompanyWalletSummaryModel> {
    return this.service.summary(args);
  }

  /** No cache: a constant list, no query behind it. */
  @Query(() => [CompanyWalletFeeOptionModel])
  @Permissions('wallet.company.view', 'wallet.viewAll')
  companyWalletFeeOptions(): CompanyWalletFeeOptionModel[] {
    return [...COMPANY_FEE_OPTIONS];
  }

  /** Excel of the current view, or of the ticked rows. Poll `adminExportJob`. */
  @Mutation(() => ExportJobModel)
  @Permissions('wallet.company.view', 'wallet.viewAll', 'exports.create')
  companyWalletStartExport(
    @Args() args: CompanyWalletArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.files.startExport(args, me.id);
  }

  /** PDF of the current view. Poll `adminExportJob`. */
  @Mutation(() => ExportJobModel)
  @Permissions('wallet.company.view', 'wallet.viewAll')
  companyWalletStartStatement(
    @Args() args: CompanyWalletArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.files.startStatement(args, me.id);
  }

  @Query(() => Int)
  @Permissions('wallet.company.view', 'wallet.viewAll')
  companyWalletDispatchedCount(
    @Args('merchantIds', { type: () => [ID], nullable: true })
    merchantIds?: string[],
  ): Promise<number> {
    return this.service.dispatchedCount(numeric(merchantIds));
  }

  @Query(() => CompanyWalletDispatchedModel, {
    description: 'Orders in DIP of every merchant, or of the picked ones.',
  })
  @Permissions('wallet.company.view', 'wallet.viewAll')
  companyWalletDispatched(
    @CurrentUser() me: AuthContextUser,
    @Args('merchantIds', { type: () => [ID], nullable: true })
    merchantIds?: string[],
    @Args('showIn', { type: () => String, nullable: true }) showIn?: string,
  ): Promise<CompanyWalletDispatchedModel> {
    const orders = this.modules.get(OrdersService, { strict: false });
    return this.service.dispatched(
      numeric(merchantIds),
      me.id,
      (ids) => orders.finBadgesFor(ids),
      showIn,
    );
  }

  /** The Set Currency list. */
  @Query(() => [WalletCurrencyModel])
  @Permissions('wallet.company.view', 'wallet.viewAll')
  companyWalletCurrencies(): Promise<WalletCurrencyModel[]> {
    return this.service.currencies();
  }
}

/** Same limits as the `merchantIds` filter of the table. */
const numeric = (ids?: string[]): string[] =>
  (ids ?? []).filter((x) => /^\d{1,18}$/.test(x)).slice(0, 100);
