import { AppException } from '../common/errors/app.exception';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { OrdersService } from '../orders/orders.service';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { WalletService, type WalletViewer } from './wallet.service';
import { WalletWriteService } from './wallet-write.service';
import { WalletStatementService } from './wallet-statement.service';
import { WalletCorrectionService } from './wallet-correction.service';
import { ExportJobModel } from '../admin/admin.models';
import { CreateManualWalletTxnInput, WalletCurrencyModel } from './manual-txn';
import { SetWalletHoldInput } from './wallet-hold';
import { WalletHoldService } from './wallet-hold.service';
import {
  SetWalletTxnStatusInput,
  WalletCountryModel,
  WalletDispatchedModel,
  WalletOverviewModel,
  WalletTxnCorrectionInput,
  WalletTxnCorrectionPreviewModel,
  WalletTxnDetailModel,
  WalletTxnListArgs,
  WalletTxnPageModel,
  WalletTotalModel,
} from './wallet.models';

/**
 * Wallet (031).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THREE GRANTS
 * ─────────────────────────────────────────────────────────────────────────────
 *   wallet.view      see MY wallet — the three cards, my transactions, my
 *                    detail drawer. Every seller holds it.
 *   wallet.viewAll   see ANYONE'S. Staff / accounting. The ONLY thing that
 *                    widens a query past `userId = me`; the decision lives in
 *                    WalletService.resolveTarget, one place, for the reason
 *                    OrdersService.scopeFor spells out.
 *   wallet.review    approve / hold / reject a settled transaction. The
 *                    accountant grant. Split from `.viewAll` because reading a
 *                    balance and withholding a payout are different trust
 *                    levels.
 *
 * NOTHING HERE IS PUBLIC — a wallet is money tied to a named user.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class WalletResolver {
  constructor(
    private readonly wallet: WalletService,
    private readonly write: WalletWriteService,
    private readonly authz: AuthzService,
    private readonly statements: WalletStatementService,
    private readonly corrections: WalletCorrectionService,
    private readonly holds: WalletHoldService,
    private readonly scope: MerchantScopeService,
    private readonly modules: ModuleRef,
  ) {}

  /**
   * Start a wallet statement PDF (078): opening balance, every movement and
   * closing balance for the wallet table's CURRENT filters (date window, order
   * ids, type, kind, status, currency, amount, countries). A background job — poll it
   * with `adminExportJob(id)`, download from `downloadUrl` (owner-checked).
   * Scoped like the grid: a merchant gets his own wallet; `userId` is honoured
   * only for `wallet.viewAll`.
   */
  @Mutation(() => ExportJobModel)
  @Permissions('wallet.view')
  async walletStartStatement(
    @Args() args: WalletTxnListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    // The wallet table's own args — the statement prints exactly the filters
    // on screen (validated by the same DTO as the grid).
    return this.statements.start(await this.viewer(me), args);
  }

  private async viewer(me: AuthContextUser): Promise<WalletViewer> {
    const canViewAll = await this.authz.hasAll(me.id, ['wallet.viewAll']);
    if (canViewAll) return { id: me.id, canViewAll };
    const held = await this.authz.getEffectivePermissions(me.id);
    if (held.has('wallet.viewAgency')) {
      const sc = await this.scope.resolve(
        me.id,
        { all: 'wallet.viewAll', agency: 'wallet.viewAgency', self: 'wallet.view' },
        held,
      );
      if (sc.kind === 'agency') return { id: me.id, canViewAll, agencyIds: sc.ids };
    }
    return { id: me.id, canViewAll };
  }

  // ── Reads ──────────────────────────────────────────────────────────────────

  @Query(() => WalletOverviewModel, {
    description:
      'The three wallet cards: Pending, Withdrawn, Estimated Revenue. USD.',
  })
  @Permissions('wallet.view')
  async walletOverview(
    @CurrentUser() me: AuthContextUser,
    @Args('userId', { type: () => ID, nullable: true }) userId?: string,
  ): Promise<WalletOverviewModel> {
    return this.wallet.overview(await this.viewer(me), userId ?? null);
  }

  @Query(() => WalletTxnPageModel, {
    name: 'walletTransactions',
    description:
      'The wallet transaction grid. Page-paginated; never unbounded.',
  })
  @Permissions('wallet.view')
  async walletTransactions(
    @Args() args: WalletTxnListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<WalletTxnPageModel> {
    return this.wallet.list(await this.viewer(me), args);
  }

  @Query(() => [WalletTotalModel], {
    name: 'walletTotals',
    description:
      'Footer totals (approved rows, per currency) over the WHOLE filtered set, not one page. Same filters and scope as walletTransactions.',
  })
  @Permissions('wallet.view')
  async walletTotals(
    @Args() args: WalletTxnListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<WalletTotalModel[]> {
    return this.wallet.totals(await this.viewer(me), args);
  }

  @Query(() => [WalletCountryModel], {
    name: 'walletCountries',
    description:
      'Countries that have wallet rows — the Source filter options. Scoped like the grid.',
  })
  @Permissions('wallet.view')
  async walletCountries(
    @CurrentUser() me: AuthContextUser,
    @Args('userId', { type: () => ID, nullable: true }) userId?: string,
  ): Promise<WalletCountryModel[]> {
    return this.wallet.countries(await this.viewer(me), userId ?? null);
  }

  @Query(() => Int, { name: 'walletDispatchedCount' })
  @Permissions('wallet.view')
  async walletDispatchedCount(
    @CurrentUser() me: AuthContextUser,
    @Args('userId', { type: () => ID, nullable: true }) userId?: string,
  ): Promise<number> {
    return this.wallet.dispatchedCount(await this.viewer(me), userId ?? null);
  }

  @Query(() => WalletDispatchedModel, {
    name: 'walletDispatched',
    description:
      'Orders currently in DIP for one wallet (COD, fees) + per-currency totals. Scoped like the grid.',
  })
  @Permissions('wallet.view')
  async walletDispatched(
    @CurrentUser() me: AuthContextUser,
    @Args('userId', { type: () => ID, nullable: true }) userId?: string,
  ): Promise<WalletDispatchedModel> {
    // Looked up at call time: OrdersModule imports WalletModule, not the reverse.
    const orders = this.modules.get(OrdersService, { strict: false });
    return this.wallet.dispatched(await this.viewer(me), userId ?? null, (ids) =>
      orders.finBadgesFor(ids),
    );
  }

  @Query(() => WalletTxnPageModel, {
    name: 'adminWalletTransactions',
    description:
      "Every user's transactions, newest first — the admin Transactions page. Not scoped to one wallet; `userId` here is a filter, not a boundary.",
  })
  @Permissions('wallet.viewAll')
  async adminWalletTransactions(
    @Args() args: WalletTxnListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<WalletTxnPageModel> {
    return this.wallet.adminList(args, me.id);
  }

  /**
   * 127 — an agency's merchants' transactions (read-only feed). Same page model
   * as `adminWalletTransactions`, but the scope is the agency's own set, never
   * the whole platform. Cache signature carries the agency token.
   */
  @Query(() => WalletTxnPageModel, { name: 'agencyWalletTransactions' })
  @Permissions('wallet.viewAgency')
  async agencyWalletTransactions(
    @Args() args: WalletTxnListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<WalletTxnPageModel> {
    const v = await this.viewer(me);
    if (!v.agencyIds) throw AppException.forbidden();
    return this.wallet.adminList(args, me.id, {
      ids: v.agencyIds,
      token: `ag${me.id}v${await this.scope.version()}`,
    });
  }

  @Query(() => WalletTxnDetailModel, {
    description:
      'One transaction expanded — order, fee lines, product cost, the ledger split, the settlement math.',
  })
  @Permissions('wallet.view')
  async walletTransaction(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<WalletTxnDetailModel> {
    return this.wallet.detail(await this.viewer(me), id);
  }

  // ── Write ──────────────────────────────────────────────────────────────────

  /** 141 — currencies with a usable rate, for the manual transaction form. */
  @Query(() => [WalletCurrencyModel])
  async walletCurrencies(
    @CurrentUser() me: AuthContextUser,
  ): Promise<WalletCurrencyModel[]> {
    // Either side of the form needs it, and @Permissions means ALL.
    if (
      !(await this.authz.hasAny(me.id, [
        'wallet.review',
        'traders.wallet.manage',
      ]))
    ) {
      throw AppException.forbidden();
    }
    return this.wallet.currencies();
  }

  @Mutation(() => ID, {
    description:
      'Add money to a merchant wallet, or take it off (141). Approved at once and moves the available balance. Returns the transaction id.',
  })
  @Permissions('wallet.review')
  async createManualWalletTxn(
    @Args('input') input: CreateManualWalletTxnInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return (await this.write.createManual(input, me.id)).toString();
  }

  @Mutation(() => Boolean, {
    description:
      'Hold part of a merchant balance so it cannot be withdrawn (143). The amount replaces the old hold; "0" removes it. Moves no money.',
  })
  @Permissions('wallet.review')
  async setWalletHold(
    @Args('input') input: SetWalletHoldInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.holds.set(input, me.id);
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'Accountant action: approve / hold (pending) / reject one settled transaction. Moves the card totals; never the ledger.',
  })
  @Permissions('wallet.review')
  async setWalletTxnStatus(
    @Args('input') input: SetWalletTxnStatusInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.write.setTxnStatus(
      BigInt(input.txnId),
      input.status,
      me.id,
      input.note ?? null,
    );
    return true;
  }

  @Query(() => WalletTxnCorrectionPreviewModel, {
    description:
      'Live preview of an admin correction: the recomputed breakdown, the new amount and what it adds to / takes from the balance. Writes nothing.',
  })
  @Permissions('wallet.review')
  async walletTxnCorrectionPreview(
    @Args('input') input: WalletTxnCorrectionInput,
  ): Promise<WalletTxnCorrectionPreviewModel> {
    return this.corrections.preview(input);
  }

  @Mutation(() => ID, {
    description:
      'Admin correction: rejects the wrong transaction (note required) and writes a replacement with the edited numbers, moving the wallet balance. Wallet only - the order and its ledger are untouched. Returns the new transaction id.',
  })
  @Permissions('wallet.review')
  async correctWalletTxn(
    @Args('input') input: WalletTxnCorrectionInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    const r = await this.corrections.correct(input, me.id);
    return r.newTxnId.toString();
  }

  @Mutation(() => Boolean, {
    description:
      'Hard-delete one transaction off the admin Transactions feed. Prunes the row; does NOT move any balance (wallet_rollup is the durable ledger). Same semantics as the 30-day sweep. Gated by `wallet.viewAll` — it moves no money, so seeing every wallet is enough.',
  })
  @Permissions('wallet.viewAll')
  async deleteWalletTxn(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.write.deleteTxn(BigInt(id), me.id);
    return true;
  }
}
