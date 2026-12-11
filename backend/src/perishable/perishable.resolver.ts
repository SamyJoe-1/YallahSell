import { UseGuards } from '@nestjs/common';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { AppException } from '../common/errors/app.exception';
import {
  PerishableBatchModel,
  PerishableSetInput,
  PerishableSplitInput,
  PerishableStatusModel,
  SkuExpiredStockInput,
  SkuExpiredStockModel,
} from './perishable.models';
import { PerishableService, type BatchView } from './perishable.service';

function toModel(b: BatchView): PerishableBatchModel {
  return {
    id: b.id,
    skuId: b.skuId,
    skuCode: b.skuCode,
    qty: b.qty,
    remaining: b.remaining,
    expiresAt: new Date(b.expiresAt),
    closedAt: b.closedAt ? new Date(b.closedAt) : null,
    closedReason: b.closedReason ?? null,
    expiredQty: b.expiredQty ?? null,
    source: b.source,
  };
}

/**
 * Perishable stock — admin GraphQL surface (spec 2026-12-10).
 *
 * Auth: staff only. Reading batches needs `products.view` AND `products.stock`
 * (a merchant holds view but not stock — platform batch dates are not theirs).
 * The flag flip is a bulk action: `products.bulk` + `products.manage`, the same
 * pair the bulk status action asks for.
 *
 * CACHE POLICY: reads go through `PerishableService.batchesFor`
 * (`perishable:batches:{productId}`, 7d, invalidated by every write below).
 * IDEMPOTENCY: none of the neighbouring admin mutations (adjustStock, bulk
 * actions) take a client key; these are naturally safe to retry — reset and
 * split are replace-to-target-state, set-perishable is a flag set, and
 * expired-stock is a compare-and-swap that refuses a stale retry.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class PerishableResolver {
  constructor(private readonly perishable: PerishableService) {}

  @Query(() => [PerishableBatchModel])
  @Permissions('products.view', 'products.stock')
  async perishableBatches(
    @Args('productId', { type: () => Int }) productId: number,
  ): Promise<PerishableBatchModel[]> {
    return (await this.perishable.batchesFor(productId)).map(toModel);
  }

  @Query(() => [PerishableStatusModel])
  @Permissions('products.view', 'products.stock')
  async perishableStatus(
    @Args('productIds', { type: () => [Int] }) productIds: number[],
  ): Promise<PerishableStatusModel[]> {
    if (
      !Array.isArray(productIds) ||
      productIds.length > 100 ||
      productIds.some((n) => !Number.isInteger(n) || n < 1)
    ) {
      throw AppException.validation('Send between 0 and 100 valid product ids.');
    }
    return this.perishable.statusFor(productIds);
  }

  @Mutation(() => Int)
  @Permissions('products.bulk', 'products.manage')
  async productsSetPerishable(
    @Args('input') input: PerishableSetInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    await this.perishable.setPerishable(input.ids, input.on, me.id);
    return new Set(input.ids).size;
  }

  @Mutation(() => [PerishableBatchModel])
  @Permissions('products.stock')
  async perishableReset(
    @Args('productId', { type: () => Int }) productId: number,
    @Args('skuId', { type: () => ID }) skuId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PerishableBatchModel[]> {
    if (!Number.isInteger(productId) || productId < 1 || !/^\d+$/.test(skuId)) {
      throw AppException.validation('Invalid product or SKU id.');
    }
    await this.perishable.reset(productId, BigInt(skuId), me.id);
    return (await this.perishable.batchesFor(productId)).map(toModel);
  }

  @Mutation(() => [PerishableBatchModel])
  @Permissions('products.stock')
  async perishableSplit(
    @Args('input') input: PerishableSplitInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PerishableBatchModel[]> {
    await this.perishable.split(input.productId, BigInt(input.skuId), input.parts, me.id);
    return (await this.perishable.batchesFor(input.productId)).map(toModel);
  }

  @Mutation(() => SkuExpiredStockModel)
  @Permissions('products.stock')
  async skuSetExpiredStock(
    @Args('input') input: SkuExpiredStockInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SkuExpiredStockModel> {
    return this.perishable.setExpiredStock(BigInt(input.skuId), input.value, input.expectedValue, me.id);
  }
}
