import { UseGuards } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ExportJobModel } from '../admin/admin.models';
import type { AuthContextUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { AppException } from '../common/errors/app.exception';
import { PurchaseExportService } from './purchase-export.service';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchasePaymentsService } from './purchase-payments.service';
import { PurchaseReceivingService } from './purchase-receiving.service';
import { PurchaseReportsService } from './purchase-reports.service';
import { PurchaseStockService } from './purchase-stock.service';
import { PurchaseAccess } from './purchases.access';
import {
  AddPurchasePaymentInput,
  EXPORT_FORMATS,
  MAX_BULK,
  PurchaseHealthArgs,
  PurchaseManifestInput,
  PurchaseMoneyArgs,
  PurchaseWalletArgs,
  PurchaseWalletExportArgs,
  PurchaseMoneyExportArgs,
  PurchaseOrdersExportArgs,
  PurchasePaymentsArgs,
  PurchaseProductsExportArgs,
  PurchaseStockLineInput,
  PurchaseSuppliersExportArgs,
  ReceivePurchaseGoodsInput,
  RESET_TYPES,
  type PurchaseExportFormat,
  type PurchaseResetType,
} from './purchases.inputs';
import {
  PurchaseAnalyticsModel,
  PurchaseOrderDetailModel,
  PurchasePaymentPageModel,
  PurchaseProductBreakdownModel,
  PurchaseProductHealthPageModel,
  PurchaseStockPreviewModel,
  PurchaseWalletModel,
} from './purchases.models';
import { orderId } from './purchases.resolver';

const format = (v: string): PurchaseExportFormat => {
  if (!EXPORT_FORMATS.includes(v as PurchaseExportFormat)) {
    throw AppException.validation('Pick PDF or Excel.');
  }
  return v as PurchaseExportFormat;
};

/** Order Purchases (145): payments, goods, stock, wallets, analytics, files. */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class PurchasesMoneyResolver {
  constructor(
    private readonly access: PurchaseAccess,
    private readonly orders: PurchaseOrdersService,
    private readonly payments: PurchasePaymentsService,
    private readonly receiving: PurchaseReceivingService,
    private readonly stock: PurchaseStockService,
    private readonly reports: PurchaseReportsService,
    private readonly exports: PurchaseExportService,
  ) {}

  private async fresh(
    id: bigint,
    me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    return this.orders.detail(id, await this.access.caps(me.id));
  }

  // ── Payments ──────────────────────────────────────────────────────────────

  @Query(() => PurchasePaymentPageModel)
  @Permissions('purchases.payments.view')
  async purchasePayments(
    @Args() args: PurchasePaymentsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchasePaymentPageModel> {
    return this.payments.list(args, await this.access.caps(me.id));
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.payments.manage')
  async setPurchaseCredit(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    await this.payments.setCredit(orderId(id), me.id);
    return this.fresh(orderId(id), me);
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.payments.manage')
  async addPurchasePayment(
    @Args('input') input: AddPurchasePaymentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    await this.payments.add(input, me.id);
    return this.fresh(BigInt(input.orderId), me);
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.payments.void')
  async voidPurchasePayment(
    @Args('id', { type: () => ID }) id: string,
    @Args('reason', { type: () => String, nullable: true })
    reason: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    const clean = reason?.trim().slice(0, 255) || null;
    return this.fresh(await this.payments.void(orderId(id), clean, me.id), me);
  }

  // ── Goods and stock ───────────────────────────────────────────────────────

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.receive')
  async receivePurchaseGoods(
    @Args('input') input: ReceivePurchaseGoodsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    await this.receiving.receive(input, me.id);
    return this.fresh(BigInt(input.orderId), me);
  }

  @Query(() => PurchaseStockPreviewModel)
  @Permissions('purchases.orders.finish')
  async purchaseStockPreview(
    @Args('orderIds', { type: () => [ID] }) ids: string[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseStockPreviewModel> {
    if (ids.length > MAX_BULK)
      throw AppException.validation(`Up to ${MAX_BULK} orders at once.`);
    return this.stock.preview(ids.map(orderId), await this.access.caps(me.id));
  }

  /** Raises stock and finishes the orders, all or nothing. Answers their ids. */
  @Mutation(() => [ID])
  @Permissions('purchases.orders.finish')
  confirmPurchaseStock(
    @Args('lines', { type: () => [PurchaseStockLineInput] })
    lines: PurchaseStockLineInput[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<string[]> {
    if (lines.length === 0 || lines.length > 2000) {
      throw AppException.validation(
        'Confirm between 1 and 2,000 rows at once.',
      );
    }
    return this.stock.confirm(lines, me.id);
  }

  @Mutation(() => PurchaseOrderDetailModel)
  @Permissions('purchases.orders.reset')
  async resetPurchaseOrder(
    @Args('id', { type: () => ID }) id: string,
    @Args('type') type: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseOrderDetailModel> {
    if (!RESET_TYPES.includes(type as PurchaseResetType)) {
      throw AppException.validation('Pick what to reset.');
    }
    await this.stock.reset(orderId(id), type as PurchaseResetType, me.id);
    return this.fresh(orderId(id), me);
  }

  // ── Wallet and analytics ──────────────────────────────────────────────────

  @Query(() => PurchaseWalletModel)
  @Permissions('purchases.wallet.view')
  async purchaseWallet(
    @Args() args: PurchaseWalletArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseWalletModel> {
    return this.reports.wallet(args, await this.access.caps(me.id));
  }

  @Query(() => PurchaseAnalyticsModel)
  @Permissions('purchases.analytics.view')
  async purchaseAnalytics(
    @Args() args: PurchaseMoneyArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseAnalyticsModel> {
    return this.reports.analytics(args, await this.access.caps(me.id));
  }

  @Query(() => PurchaseProductHealthPageModel)
  @Permissions('purchases.analytics.view')
  async purchaseProductsHealth(
    @Args() args: PurchaseHealthArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseProductHealthPageModel> {
    return this.reports.productsHealth(args, await this.access.caps(me.id));
  }

  /** The pop-ups of Products Health. `productId` says which product. */
  @Query(() => PurchaseProductBreakdownModel)
  @Permissions('purchases.analytics.view')
  async purchaseProductBreakdown(
    @Args() args: PurchaseMoneyArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<PurchaseProductBreakdownModel> {
    return this.reports.productBreakdown(args, await this.access.caps(me.id));
  }

  // ── Exports (PDF or Excel). Poll with `adminExportJob`. ───────────────────

  @Mutation(() => ExportJobModel)
  @Permissions('purchases.export', 'purchases.suppliers.view')
  async exportPurchaseSuppliers(
    @Args() args: PurchaseSuppliersExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.suppliers(
      args,
      args.format,
      me.id,
      await this.access.caps(me.id),
    );
  }

  @Mutation(() => ExportJobModel)
  @Permissions('purchases.export', 'purchases.view')
  async exportPurchaseProducts(
    @Args() args: PurchaseProductsExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.products(
      args,
      args.format,
      me.id,
      await this.access.caps(me.id),
    );
  }

  @Mutation(() => ExportJobModel)
  @Permissions('purchases.export', 'purchases.orders.view')
  async exportPurchaseOrders(
    @Args() args: PurchaseOrdersExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.orders(
      args,
      args.format,
      me.id,
      await this.access.caps(me.id),
    );
  }

  @Mutation(() => ExportJobModel)
  @Permissions('purchases.export', 'purchases.wallet.view')
  async exportPurchaseWallet(
    @Args() args: PurchaseWalletExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.wallet(
      args,
      args.format,
      me.id,
      await this.access.caps(me.id),
    );
  }

  @Mutation(() => ExportJobModel)
  @Permissions('purchases.export', 'purchases.analytics.view')
  async exportPurchaseAnalytics(
    @Args() args: PurchaseMoneyExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.analytics(
      args,
      args.format,
      me.id,
      await this.access.caps(me.id),
    );
  }

  @Mutation(() => ExportJobModel)
  @Permissions('purchases.export', 'purchases.orders.view')
  async exportPurchaseOrder(
    @Args('id', { type: () => ID }) id: string,
    @Args('format') f: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.document(
      orderId(id),
      format(f),
      me.id,
      await this.access.caps(me.id),
    );
  }

  @Mutation(() => ExportJobModel)
  @Permissions('purchases.export', 'purchases.orders.view')
  async exportPurchaseManifest(
    @Args('input') input: PurchaseManifestInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.manifest(input, me.id, await this.access.caps(me.id));
  }
}
