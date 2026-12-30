import { UseGuards } from '@nestjs/common';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { AuthContextUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { AppException } from '../common/errors/app.exception';
import { PurchaseOrderStatus } from '../prisma/catalog/generated';
import { PurchaseBulkService } from './purchase-bulk.service';
import { UNLOCK_KEY, type TotalsChoice } from './purchase-order-core';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchaseOrdersWriteService } from './purchase-orders-write.service';
import { PurchaseProductsService } from './purchase-products.service';
import { PurchaseSuppliersService } from './purchase-suppliers.service';
import { PurchaseAccess } from './purchases.access';
import {
  BulkPurchaseOrdersInput,
  CreatePurchaseOrderInput,
  PurchaseOrdersArgs,
  PurchaseProductsArgs,
  PurchaseSuppliersArgs,
  SavePurchaseItemInput,
  SavePurchasePricingInput,
  SavePurchaseSupplierInput,
  SetPurchaseTotalsInput,
  TOTALS_CHOICES,
  UpdatePurchaseOrderInput,
} from './purchases.inputs';
import {
  PurchaseBulkResultModel,
  PurchaseFormOptionsModel,
  PurchaseOrderDetailModel,
  PurchaseOrderPageModel,
  PurchaseOrdersSummaryModel,
  PurchaseOfferModel,
  PurchasePriceModel,
  PurchaseProductPageModel,
  PurchaseSkuChoiceModel,
  PurchaseSupplierModel,
  PurchaseSupplierPageModel,
  PurchaseSupplierProductModel,
} from './purchases.models';

export const orderId = (raw: string): bigint => {
  if (!/^\d{1,18}$/.test(raw))
    throw AppException.notFound('This order does not exist.');
  return BigInt(raw);
};

const totalsChoice = (raw: string | null): TotalsChoice | null => {
  if (raw !== null && !TOTALS_CHOICES.includes(raw as TotalsChoice))
    throw AppException.validation('Choose what happens to the totals.');
  return raw as TotalsChoice | null;
};

/**
 * Order Purchases (145): suppliers, products, prices, orders. Staff only: no
 * merchant, agent or agency role holds a `purchases.*` key. Every read passes
 * the viewer's caps down, so a hidden phone, cost or payment is removed here on
 * the server. An order write answers with the fresh order.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class PurchasesResolver {
  constructor(
    private readonly access: PurchaseAccess,
    private readonly suppliers: PurchaseSuppliersService,
    private readonly products: PurchaseProductsService,
    private readonly orders: PurchaseOrdersService,
    private readonly write: PurchaseOrdersWriteService,
    private readonly bulk: PurchaseBulkService,
  ) {}

  @Query(() => PurchaseFormOptionsModel)
  @Permissions('purchases.view')
  async purchaseFormOptions(
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseFormOptionsModel> {
    return this.suppliers.options(await this.access.caps(me.id));
  }

  // ── Suppliers ─────────────────────────────────────────────────────────────

  @Query(() => PurchaseSupplierPageModel)
  @Permissions('purchases.suppliers.view')
  async purchaseSuppliers(
    @Args() args: PurchaseSuppliersArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseSupplierPageModel> {
    return this.suppliers.list(args, await this.access.caps(me.id));
  }

  @Query(() => PurchaseSupplierModel)
  @Permissions('purchases.suppliers.view')
  async purchaseSupplier(
    @Args('id', { type: () => Int }) id: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseSupplierModel> {
    return this.suppliers.one(id, await this.access.caps(me.id));
  }

  @Query(() => [PurchaseSupplierProductModel])
  @Permissions('purchases.suppliers.view')
  async purchaseSupplierProducts(
    @Args('supplierId', { type: () => Int }) supplierId: number,
    @Args('search', { type: () => String, nullable: true })
    search: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseSupplierProductModel[]> {
    return this.products.supplierProducts(
      supplierId,
      search?.slice(0, 100) ?? null,
      await this.access.caps(me.id),
    );
  }

  @Mutation(() => PurchaseSupplierModel)
  @Permissions('purchases.suppliers.manage')
  async savePurchaseSupplier(
    @Args('input') input: SavePurchaseSupplierInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseSupplierModel> {
    const caps = await this.access.caps(me.id);
    return this.suppliers.one(
      await this.suppliers.save(input, me.id, caps),
      caps,
    );
  }

  @Mutation(() => String, {
    description:
      '`deleted`, or `archived` when only deleted orders point to it. Refused while it has orders.',
  })
  @Permissions('purchases.suppliers.manage')
  async deletePurchaseSupplier(
    @Args('id', { type: () => Int }) id: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.suppliers.remove(id, me.id, await this.access.caps(me.id));
  }

  @Mutation(() => Boolean)
  @Permissions('purchases.suppliers.manage')
  restorePurchaseSupplier(
    @Args('id', { type: () => Int }) id: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.suppliers.restore(id, me.id);
  }

  // ── Products and prices ───────────────────────────────────────────────────

  @Query(() => PurchaseProductPageModel)
  @Permissions('purchases.view')
  async purchaseProducts(
    @Args() args: PurchaseProductsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseProductPageModel> {
    return this.products.list(args, await this.access.caps(me.id));
  }

  @Query(() => [PurchasePriceModel])
  @Permissions('purchases.view')
  async purchasePrices(
    @Args('productId', { type: () => Int }) productId: number,
    @Args('supplierId', { type: () => Int, nullable: true })
    supplierId: number | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchasePriceModel[]> {
    return this.products.prices(
      productId,
      supplierId ?? null,
      await this.access.caps(me.id),
    );
  }

  @Query(() => [PurchaseSkuChoiceModel])
  @Permissions('purchases.orders.view')
  async purchaseSkuChoices(
    @Args('productId', { type: () => Int }) productId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseSkuChoiceModel[]> {
    return this.products.skuChoices(productId, await this.access.caps(me.id));
  }

  @Query(() => [PurchaseOfferModel])
  @Permissions('purchases.view')
  async purchaseOffers(
    @Args('productId', { type: () => Int }) productId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOfferModel[]> {
    return this.products.offers(productId, await this.access.caps(me.id));
  }

  @Mutation(() => Boolean)
  @Permissions('purchases.prices.manage')
  async savePurchasePricing(
    @Args('input') input: SavePurchasePricingInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.products.savePricing(
      input,
      me.id,
      await this.access.caps(me.id),
    );
    return true;
  }

  // ── Orders ────────────────────────────────────────────────────────────────

  private async fresh(
    id: bigint,
    me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    return this.orders.detail(id, await this.access.caps(me.id));
  }

  @Query(() => PurchaseOrderPageModel)
  @Permissions('purchases.orders.view')
  async purchaseOrders(
    @Args() args: PurchaseOrdersArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderPageModel> {
    return this.orders.list(args, await this.access.caps(me.id));
  }

  @Query(() => PurchaseOrdersSummaryModel)
  @Permissions('purchases.orders.view')
  async purchaseOrderSummary(
    @Args() args: PurchaseOrdersArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrdersSummaryModel> {
    return this.orders.summary(args, await this.access.caps(me.id));
  }

  @Query(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.view')
  purchaseOrder(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    return this.fresh(orderId(id), me);
  }

  @Mutation(() => ID)
  @Permissions('purchases.orders.create')
  async createPurchaseOrder(
    @Args('input') input: CreatePurchaseOrderInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    // Lines carry buying prices: the same right as adding one later.
    if (input.items?.length && !(await this.access.caps(me.id)).costs) {
      throw AppException.forbidden('You cannot add products with prices.');
    }
    return String(await this.write.create(input, me.id));
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.edit')
  async updatePurchaseOrder(
    @Args('input') input: UpdatePurchaseOrderInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    await this.write.update(
      input,
      me.id,
      await this.access.has(me.id, UNLOCK_KEY),
    );
    return this.fresh(BigInt(input.id), me);
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.edit', 'purchases.costs.view')
  async savePurchaseItem(
    @Args('input') input: SavePurchaseItemInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    await this.write.saveItem(
      input,
      me.id,
      await this.access.has(me.id, UNLOCK_KEY),
    );
    return this.fresh(BigInt(input.orderId), me);
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.edit')
  async deletePurchaseItem(
    @Args('id', { type: () => ID }) id: string,
    @Args('totals', { type: () => String, nullable: true })
    totals: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    const order = await this.write.deleteItem(
      orderId(id),
      me.id,
      await this.access.has(me.id, UNLOCK_KEY),
      totalsChoice(totals ?? null),
    );
    return this.fresh(order, me);
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.edit')
  async setPurchaseTotals(
    @Args('input') input: SetPurchaseTotalsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    await this.write.setTotals(
      input,
      me.id,
      await this.access.caps(me.id),
      await this.access.has(me.id, UNLOCK_KEY),
    );
    return this.fresh(BigInt(input.orderId), me);
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.view')
  async setPurchaseStatus(
    @Args('id', { type: () => ID }) id: string,
    @Args('status', { type: () => PurchaseOrderStatus })
    status: PurchaseOrderStatus,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    if (
      !(await this.access.has(me.id, PurchaseBulkService.statusKey(status)))
    ) {
      throw AppException.forbidden();
    }
    await this.write.setStatus(orderId(id), status, me.id);
    return this.fresh(orderId(id), me);
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.edit')
  async setPurchaseComplaint(
    @Args('id', { type: () => ID }) id: string,
    @Args('text', { type: () => String, nullable: true }) text: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    const clean = text?.trim() || null;
    if (clean && clean.length > 2000)
      throw AppException.validation('Up to 2,000 characters.');
    await this.write.setComplaint(orderId(id), clean, me.id);
    return this.fresh(orderId(id), me);
  }

  @Mutation(() => Boolean)
  @Permissions('purchases.orders.delete')
  async deletePurchaseOrder(
    @Args('id', { type: () => ID }) id: string,
    @Args('totals', { type: () => String, nullable: true })
    totals: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.write.remove(orderId(id), me.id, totalsChoice(totals ?? null));
    return true;
  }

  /** The permission depends on the action, so the service checks it. */
  @Mutation(() => PurchaseBulkResultModel)
  @Permissions('purchases.orders.view')
  bulkPurchaseOrders(
    @Args('input') input: BulkPurchaseOrdersInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseBulkResultModel> {
    return this.bulk.run(input, me.id);
  }
}
