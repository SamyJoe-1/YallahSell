import { UseGuards } from '@nestjs/common';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ExportJobModel } from '../admin/admin.models';
import type { AuthContextUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CreateManualTraderTxnInput } from '../wallet/manual-txn';
import { TraderDueService } from './trader-due.service';
import { TraderWalletStatementService } from './trader-wallet-statement.service';
import { TraderWalletWriteService } from './trader-wallet-write.service';
import { TraderWalletService } from './trader-wallet.service';
import {
  CorrectTraderWalletTxnInput,
  ProductTraderDuesModel,
  SaveProductTraderDuesInput,
  SetTraderWalletTxnStatusInput,
  TraderListStatModel,
  TraderStatusModel,
  TraderWalletCountryModel,
  TraderWalletDeliveredPageModel,
  TraderWalletDispatchedModel,
  TraderWalletOverviewModel,
  TraderWalletProductModel,
  TraderWalletTotalModel,
  TraderWalletTxnDetailModel,
  TraderWalletTxnListArgs,
  TraderWalletTxnPageModel,
  TraderWithdrawInput,
} from './trader-wallet.models';

/**
 * Trader wallet (140). Staff only: a trader has no login, and no merchant or
 * agency role holds these keys.
 *   traders.wallet.view    read a wallet and a product's due amounts
 *   traders.wallet.manage  change due amounts, review / correct, record a payout
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class TraderWalletResolver {
  constructor(
    private readonly wallet: TraderWalletService,
    private readonly write: TraderWalletWriteService,
    private readonly dues: TraderDueService,
    private readonly statements: TraderWalletStatementService,
  ) {}

  @Query(() => TraderWalletOverviewModel)
  @Permissions('traders.wallet.view')
  traderWalletOverview(
    @Args() args: TraderWalletTxnListArgs,
  ): Promise<TraderWalletOverviewModel> {
    return this.wallet.overview(args);
  }

  @Query(() => TraderWalletTxnPageModel)
  @Permissions('traders.wallet.view')
  traderWalletTransactions(
    @Args() args: TraderWalletTxnListArgs,
  ): Promise<TraderWalletTxnPageModel> {
    return this.wallet.list(args);
  }

  @Query(() => [TraderWalletTotalModel])
  @Permissions('traders.wallet.view')
  traderWalletTotals(
    @Args() args: TraderWalletTxnListArgs,
  ): Promise<TraderWalletTotalModel[]> {
    return this.wallet.totals(args);
  }

  /** Delivered orders under the same filters as the cards. */
  @Query(() => TraderWalletDeliveredPageModel)
  @Permissions('traders.wallet.view')
  traderWalletDelivered(
    @Args() args: TraderWalletTxnListArgs,
  ): Promise<TraderWalletDeliveredPageModel> {
    return this.wallet.delivered(args);
  }

  @Query(() => [TraderStatusModel])
  @Permissions('traders.view')
  traderStatuses(
    @Args('ids', { type: () => [Int] }) ids: number[],
  ): Promise<TraderStatusModel[]> {
    return this.wallet.statuses(ids);
  }

  /** Balance and order counts for one page of /traders. */
  @Query(() => [TraderListStatModel])
  @Permissions('traders.wallet.view')
  traderListStats(
    @Args('ids', { type: () => [Int] }) ids: number[],
  ): Promise<TraderListStatModel[]> {
    return this.wallet.listStats(ids);
  }

  @Query(() => [TraderWalletCountryModel])
  @Permissions('traders.wallet.view')
  traderWalletCountries(
    @Args('traderId', { type: () => Int }) traderId: number,
  ): Promise<TraderWalletCountryModel[]> {
    return this.wallet.countries(traderId);
  }

  @Query(() => [TraderWalletProductModel])
  @Permissions('traders.wallet.view')
  traderWalletProducts(
    @Args('traderId', { type: () => Int }) traderId: number,
  ): Promise<TraderWalletProductModel[]> {
    return this.wallet.products(traderId);
  }

  @Query(() => TraderWalletDispatchedModel)
  @Permissions('traders.wallet.view')
  traderWalletDispatched(
    @Args('traderId', { type: () => Int }) traderId: number,
  ): Promise<TraderWalletDispatchedModel> {
    return this.wallet.dispatched(traderId);
  }

  @Query(() => TraderWalletTxnDetailModel)
  @Permissions('traders.wallet.view')
  traderWalletTransaction(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<TraderWalletTxnDetailModel> {
    return this.wallet.detail(id);
  }

  /** PDF statement for the grid's current filters. Poll `adminExportJob(id)`. */
  @Mutation(() => ExportJobModel)
  @Permissions('traders.wallet.view')
  traderWalletStartStatement(
    @Args() args: TraderWalletTxnListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.statements.start(args, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('traders.wallet.manage')
  async setTraderWalletTxnStatus(
    @Args('input') input: SetTraderWalletTxnStatusInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.write.setStatus(
      BigInt(input.txnId),
      input.status,
      me.id,
      input.note?.trim() || null,
    );
    return true;
  }

  /** Returns the id of the transaction that replaced the wrong one. */
  @Mutation(() => ID)
  @Permissions('traders.wallet.manage')
  async correctTraderWalletTxn(
    @Args('input') input: CorrectTraderWalletTxnInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    const id = await this.write.correct(
      BigInt(input.txnId),
      input.amount,
      input.note.trim(),
      me.id,
    );
    return id.toString();
  }

  /** Record money paid out to the trader. Returns the transaction id. */
  @Mutation(() => ID)
  @Permissions('traders.wallet.manage')
  async traderWithdraw(
    @Args('input') input: TraderWithdrawInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    const id = await this.write.withdraw(
      {
        ...input,
        note: input.note?.trim() || null,
        proofPath: input.proofPath ?? null,
      },
      me.id,
    );
    return id.toString();
  }

  /** Add money to a trader's wallet, or take it off (141). Returns the id. */
  @Mutation(() => ID)
  @Permissions('traders.wallet.manage')
  async createManualTraderTxn(
    @Args('input') input: CreateManualTraderTxnInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return (await this.write.createManual(input, me.id)).toString();
  }

  @Query(() => ProductTraderDuesModel)
  @Permissions('traders.wallet.view')
  productTraderDues(
    @Args('productId', { type: () => Int }) productId: number,
  ): Promise<ProductTraderDuesModel> {
    return this.dues.get(productId);
  }

  @Mutation(() => Boolean)
  @Permissions('traders.wallet.manage')
  saveProductTraderDues(
    @Args('input') input: SaveProductTraderDuesInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.dues.save(input, me.id);
  }
}
