import { UseGuards } from '@nestjs/common';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { AdminProductService } from '../admin/admin.product.service';
import {
  SkuListAllocateInput,
  SkuListEntryModel,
  SkuListSetTotalInput,
  SkuRowCodeInput,
  SkuRowStockInput,
} from './sku-list.models';

/**
 * 073 — physical SKUs. ADMIN ONLY: reading unallocated stock, editing a total
 * and allocating all need `stock.allocate` (no seller holds it). Typing one
 * owner row's stock stays `products.stock`.
 *
 * CACHE POLICY: none — admin-only editing surface feeding writes (§5.1 hard
 * limit). Writes bump the catalog/reports namespaces via AdminProductService.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class SkuListResolver {
  constructor(private readonly products: AdminProductService) {}

  @Query(() => [SkuListEntryModel], {
    description:
      'Physical SKUs of a product, of an id list, or every one with stock left to allocate.',
  })
  @Permissions('stock.allocate')
  skuLists(
    @CurrentUser() me: AuthContextUser,
    @Args('productId', { type: () => Int, nullable: true }) productId?: number,
    @Args('ids', { type: () => [ID], nullable: true }) ids?: string[],
    @Args('onlyUnallocated', { type: () => Boolean, nullable: true }) onlyUnallocated?: boolean,
  ): Promise<SkuListEntryModel[]> {
    return this.products.skuLists({ productId, ids, onlyUnallocated: !!onlyUnallocated }, me.id);
  }

  @Mutation(() => SkuListEntryModel)
  @Permissions('stock.allocate')
  skuListSetTotal(
    @CurrentUser() me: AuthContextUser,
    @Args('input') input: SkuListSetTotalInput,
  ): Promise<SkuListEntryModel> {
    return this.products.setSkuListTotal(input, me.id);
  }

  @Mutation(() => [SkuListEntryModel])
  @Permissions('stock.allocate')
  skuListAllocate(
    @CurrentUser() me: AuthContextUser,
    @Args('input') input: SkuListAllocateInput,
  ): Promise<SkuListEntryModel[]> {
    return this.products.allocate(input, me.id);
  }

  @Query(() => Int, { description: 'How many physical SKUs have units left to allocate (positive or negative).' })
  @Permissions('stock.allocate')
  skuListsToAllocateCount(): Promise<number> {
    return this.products.countToAllocate();
  }

  @Mutation(() => SkuListEntryModel, {
    description:
      'Edit ONE owner rows stock directly. A sole owner moves the physical total with it; with several owners the units come from (or return to) what is unallocated, and anything beyond that changes the physical total — refused (rule allocation_excess) until confirmExcess.',
  })
  @Permissions('products.stock')
  skuRowSetStock(
    @CurrentUser() me: AuthContextUser,
    @Args('input') input: SkuRowStockInput,
  ): Promise<SkuListEntryModel> {
    return this.products.setRowStock(input, me.id);
  }

  @Mutation(() => SkuListEntryModel, {
    description:
      'Change ONE owner rows SKU code. The row moves to that code (created if new); with several owners the others keep the old code. Refused if another product owns the code or this owner already has it.',
  })
  @Permissions('products.skus')
  skuRowSetCode(
    @CurrentUser() me: AuthContextUser,
    @Args('input') input: SkuRowCodeInput,
  ): Promise<SkuListEntryModel> {
    return this.products.setRowCode(input, me.id);
  }
}
