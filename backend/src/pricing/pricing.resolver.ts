/**
 * The Pricing dialog's API surface (035).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE GRANT
 * ═════════════════════════════════════════════════════════════════════════════
 * Reading is `products.view` — whoever may see a product may see what it sells
 * for; the list already shows its price. WRITING is `products.pricing`, which
 * already exists and already means exactly this ("the money fields", split off
 * `products.manage` so that whoever may fix a typo in a description does not
 * thereby decide margins). Call-centre agents do not hold it; supervisors and
 * above do.
 *
 * The cross-sell board's "Add" mode is a WRITE-SIDE tool — it enumerates the
 * whole same-country catalogue with cost-derived floors on it — so that mode
 * needs the write grant. Its "View" mode (`onlySelected`) is a plain read: the
 * short, already-linked list this SKU is cross-sold with, no catalogue scan.
 * So the query is gated on `products.view` and the service demands
 * `products.pricing` only when `onlySelected` is false. A merchant (who holds
 * `products.view` but not `products.pricing`) can therefore open "View" and is
 * blocked at "Add" — which is exactly what the dialog's own buttons imply.
 */

import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { PricingService } from './pricing.service';
import {
  CrossSellBoardModel,
  ProductPricingModel,
  SaveCrossSellInput,
  SaveProductPricingInput,
} from './pricing.models';

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class PricingResolver {
  constructor(private readonly pricing: PricingService) {}

  /** Both groups of one product, with the floor and auto-fill per row. */
  @Query(() => ProductPricingModel)
  @Permissions('products.view')
  productPricing(
    @Args('productId', { type: () => Int }) productId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ProductPricingModel> {
    return this.pricing.productPricing(productId, me.id);
  }

  @Mutation(() => Int)
  @Permissions('products.pricing')
  saveProductPricing(
    @Args('input') input: SaveProductPricingInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.pricing.saveProductPricing(input, me.id);
  }

  /**
   * The candidate grid behind "View" / "Add" (036). SKU→SKU: `sourceSkuId` is
   * the primary variant, and its COUNTRY scopes everything the board can show.
   * `onlySelected` is the "View" mode — just what this SKU is already
   * cross-sold with; false is "Add" — the whole same-country catalogue.
   */
  @Query(() => CrossSellBoardModel)
  @Permissions('products.view')
  crossSellBoard(
    @CurrentUser() me: AuthContextUser,
    @Args('sourceSkuId', { type: () => ID }) sourceSkuId: string,
    @Args('merchantKey', { type: () => ID }) merchantKey: string,
    @Args('search', { type: () => String, nullable: true }) search?: string,
    @Args('onlySelected', { type: () => Boolean, nullable: true })
    onlySelected?: boolean,
  ): Promise<CrossSellBoardModel> {
    return this.pricing.crossSellBoard(
      me.id,
      BigInt(sourceSkuId),
      BigInt(merchantKey),
      search,
      onlySelected ?? false,
    );
  }

  @Mutation(() => Int)
  @Permissions('products.pricing')
  saveCrossSell(
    @Args('input') input: SaveCrossSellInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.pricing.saveCrossSell(input, me.id);
  }
}
