import { UseGuards } from '@nestjs/common';
import {
  Args,
  Field,
  ID,
  Int,
  Mutation,
  ObjectType,
  Query,
  Resolver,
} from '@nestjs/graphql';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { QsStockSyncService } from './qs-stock-sync.service';

@ObjectType('QsStockSyncPlan')
export class QsStockSyncPlanModel {
  /** Physical SKUs (sku_list ids) the bulk scan covers — one QS line each. */
  @Field(() => [ID]) skuListIds!: string[];
  /** Identifies this scan; apply writes exactly what THIS scan found. */
  @Field(() => ID) scanId!: string;
  @Field(() => Int) batchSize!: number;
}

@ObjectType('QsStockSyncOutcome')
export class QsStockSyncOutcomeModel {
  @Field(() => ID) skuListId!: string;
  /** The sole owner row; empty when several owners share the SKU. */
  @Field() skuId!: string;
  @Field() productId!: string;
  @Field() skuCode!: string;
  @Field() productTitle!: string;
  @Field() countryCode!: string;
  @Field(() => Int, { nullable: true }) accountId!: number | null;
  @Field(() => Int, { nullable: true }) before!: number | null;
  @Field(() => Int, { nullable: true }) qsQuantity!: number | null;
  @Field(() => Int, { nullable: true }) after!: number | null;
  @Field(() => Int) owners!: number;
  /** Physical total − Σ owners after the sync (null when not synced). */
  @Field(() => Int, { nullable: true }) unallocated!: number | null;
  /** will_update | will_allocate (scan) · updated | unallocated | conflict (apply) · unchanged | not_found | no_account | qs_error | skipped */
  @Field() status!: string;
  @Field() message!: string;
}

/**
 * QS stock sync — ADMIN ONLY (no seller ever holds these grants).
 *
 *   stock.sync        scan + report (writes NOTHING) and the single-row Syncing button
 *   stock.sync-apply  apply a bulk scan to real stock — top-tier only, very risky
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class QsStockSyncResolver {
  constructor(private readonly sync: QsStockSyncService) {}

  @Query(() => QsStockSyncPlanModel, {
    description:
      'Every physical SKU of an approved admin product — what a bulk scan covers — and a fresh scan id. Ids only.',
  })
  @Permissions('stock.sync')
  async qsStockSyncPlan(): Promise<QsStockSyncPlanModel> {
    return { ...(await this.sync.plan()), batchSize: QsStockSyncService.BATCH_MAX };
  }

  @Mutation(() => [QsStockSyncOutcomeModel], {
    description:
      'SCAN one batch (≤ 100 physical SKUs) against QS. Writes NOTHING to stock; the findings are held server-side under the scan id for qsStockApply.',
  })
  @Permissions('stock.sync')
  qsStockScan(
    @CurrentUser() me: AuthContextUser,
    @Args('scanId', { type: () => ID }) scanId: string,
    @Args('chunk', { type: () => Int }) chunk: number,
    @Args('skuListIds', { type: () => [ID] }) skuListIds: string[],
  ): Promise<QsStockSyncOutcomeModel[]> {
    return this.sync.scan(skuListIds, scanId, chunk, me.id);
  }

  @Mutation(() => [QsStockSyncOutcomeModel], {
    description:
      'APPLY chunk `chunk` of a scan: writes exactly what the scan found, each SKU guarded by the figures seen at scan time. Needs stock.sync-apply.',
  })
  @Permissions('stock.sync-apply')
  qsStockApply(
    @CurrentUser() me: AuthContextUser,
    @Args('scanId', { type: () => ID }) scanId: string,
    @Args('chunk', { type: () => Int }) chunk: number,
  ): Promise<QsStockSyncOutcomeModel[]> {
    return this.sync.applyScan(scanId, chunk, me.id);
  }

  @Mutation(() => [QsStockSyncOutcomeModel], {
    description:
      'The row Syncing button: scan + apply of ONE SKU (the owner row `skuId`), behind its own confirmation. One owner → row + total; several → total only, the rest is unallocated.',
  })
  @Permissions('stock.sync')
  async qsStockSyncRow(
    @CurrentUser() me: AuthContextUser,
    @Args('skuId', { type: () => ID }) skuId: string,
  ): Promise<QsStockSyncOutcomeModel[]> {
    return this.sync.syncOne(await this.sync.listIdForSku(skuId), me.id);
  }
}
