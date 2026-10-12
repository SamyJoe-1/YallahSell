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
  @Field(() => [ID]) skuIds!: string[];
  @Field(() => Int) uniqueCodes!: number;
  @Field(() => Int) batchSize!: number;
}

@ObjectType('QsStockSyncOutcome')
export class QsStockSyncOutcomeModel {
  @Field(() => ID) skuId!: string;
  @Field() productId!: string;
  @Field() skuCode!: string;
  @Field() productTitle!: string;
  @Field() countryCode!: string;
  @Field(() => Int, { nullable: true }) accountId!: number | null;
  @Field(() => Int, { nullable: true }) before!: number | null;
  @Field(() => Int, { nullable: true }) qsQuantity!: number | null;
  @Field(() => Int, { nullable: true }) after!: number | null;
  /** updated | unchanged | not_found | no_account | qs_error | conflict | skipped */
  @Field() status!: string;
  @Field() message!: string;
}

/**
 * Syncing — QS inventory → our stock. Same grant as the manual Edit
 * (`products.stock`): it is the same write, with QS supplying the number.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
@Permissions('products.stock')
export class QsStockSyncResolver {
  constructor(private readonly sync: QsStockSyncService) {}

  @Query(() => QsStockSyncPlanModel, {
    description:
      'Every platform SKU of an approved admin product — what the bulk sync covers. Ids only.',
  })
  async qsStockSyncPlan(): Promise<QsStockSyncPlanModel> {
    return { ...(await this.sync.plan()), batchSize: QsStockSyncService.BATCH_MAX };
  }

  @Mutation(() => [QsStockSyncOutcomeModel], {
    description:
      'Sync one batch (≤ 100) of SKUs from QS. `bulk` applies the approved-admin-product gate; the row button does not.',
  })
  qsStockSyncBatch(
    @CurrentUser() me: AuthContextUser,
    @Args('skuIds', { type: () => [ID] }) skuIds: string[],
    @Args('bulk', { type: () => Boolean, defaultValue: false }) bulk: boolean,
  ): Promise<QsStockSyncOutcomeModel[]> {
    return this.sync.syncMany(skuIds, me.id, { bulk });
  }
}
