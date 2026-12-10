/**
 * Products ▸ Bulk actions, GraphQL surface.
 *
 * Auth: `GqlAuthGuard` proves who; the PERMISSION depends on the action, so it
 * is asked here rather than via the static decorator —
 *   price → products.pricing    stock → products.stock    status → products.manage
 * (the status action's approval column is also checked per row against the
 * caller's review gates, exactly like the single-product Status page).
 * The same grants the single-product pages use: a bulk door must never be a
 * way round a permission the product pages enforce.
 */

import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { BulkActionsService } from './bulk-actions.service';
import {
  BULK_ACTIONS,
  BULK_GATE_PERMISSION,
  BULK_PERMISSION,
  bulkColumns,
  type BulkAction,
  type BulkMarket,
} from './bulk-actions.constants';
import {
  BulkActionColumnModel,
  BulkActionMerchantModel,
  BulkActionResultModel,
  BulkActionRunInput,
} from './bulk-actions.models';

@Resolver()
@UseGuards(GqlAuthGuard)
export class BulkActionsResolver {
  constructor(
    private readonly bulk: BulkActionsService,
    private readonly authz: AuthzService,
  ) {}

  private async gate(me: AuthContextUser, action: string): Promise<BulkAction> {
    if (!(BULK_ACTIONS as readonly string[]).includes(action)) {
      throw AppException.validation('Unknown bulk action.');
    }
    const a = action as BulkAction;
    if (!(await this.authz.hasAll(me.id, [BULK_GATE_PERMISSION, BULK_PERMISSION[a]]))) {
      throw AppException.forbidden(
        `You do not have permission to bulk-update ${a === 'price' ? 'prices' : a === 'stock' ? 'stock' : 'product status'}.`,
      );
    }
    return a;
  }

  @Query(() => [BulkActionColumnModel])
  async bulkActionColumns(
    @Args('action') action: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkActionColumnModel[]> {
    return bulkColumns(await this.gate(me, action));
  }

  @Query(() => [BulkActionMerchantModel])
  async bulkActionMerchants(
    @Args('action') action: string,
    @CurrentUser() me: AuthContextUser,
    @Args('search', { nullable: true }) search?: string,
  ): Promise<BulkActionMerchantModel[]> {
    await this.gate(me, action);
    return this.bulk.merchants(search ?? null, await this.authz.hasAll(me.id, ['users.viewPii']));
  }

  @Mutation(() => BulkActionResultModel)
  async bulkActionRun(
    @Args('input') input: BulkActionRunInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkActionResultModel> {
    const action = await this.gate(me, input.action);
    return this.bulk.run(
      {
        action,
        markets: input.markets as BulkMarket[],
        merchantId: input.merchantId ?? null,
        rows: input.rows,
      },
      me.id,
    );
  }
}
