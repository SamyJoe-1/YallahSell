import { assertMember } from '../scope/merchant-scope';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { FEE_OPTIONS } from '../finance/fee-options';
import { Prisma } from '../prisma/catalog/generated';
import { Args, ID, Int, Query, Resolver, Mutation } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import type { AuthContextUser } from '../auth/auth.types';
import {
  AdminCountriesArgs,
  AdminExportArgs,
  AdminLanesArgs,
  AdminListArgs,
  AdminPermissionsArgs,
  AdminProductsArgs,
  AdminServiceRequestsArgs,
  AdminRolesArgs,
  AdminTradersArgs,
  AdminUsersArgs,
  ServiceRequestUpdateInput,
  SetUserRolesInput,
  TraderInput,
  UpdateCountryCurrencyInput,
  UpdateCountryFeesInput,
  UpsertLaneInput,
  ArchiveInput,
  ArchiveManyInput,
  AdminArchiveArgs,
  AdminActivityArgs,
  AdminContentArgs,
  ProductTransitionInput,
  ProductInput,
  ProductContentInput,
  ProductMarketsInput,
  SkuStockInput,
  BannerInput,
  CategoryInput,
  CollectionInput,
  CountryInput,
  CityInput,
  AreaInput,
  AdminCitiesArgs,
  AdminAreasArgs,
  LaneInput,
  AdminSetPasswordInput,
  PermissionInput,
  RoleInput,
  UserInput,
  AssignAccountManagerInput,
} from './admin.args';
import {
  AdminCountryPageModel,
  AdminCityPageModel,
  AdminAreaPageModel,
  AdminLaneOriginModel,
  AdminLanePageModel,
  AdminPermissionPageModel,
  AdminProductPageModel,
  AdminServiceRequestPageModel,
  AdminTraderPageModel,
  RoleOptionModel,
  AccountManagerOptionModel,
  AdminRolePageModel,
  AdminRoleRowModel,
  AdminUserPageModel,
  AdminUserRowModel,
  AdminManagedCountModel,
  AdminMerchantStatsModel,
  AdminProductStatsModel,
  AdminBannerRowModel,
  AdminCategoryRowModel,
  AdminCollectionRowModel,
  AdminCountryDetailModel,
  ExportJobModel,
  AdminArchivePageModel,
  AdminActivityPageModel,
  AdminActivityActorModel,
  ArchiveResultModel,
  BulkArchiveOpSummaryModel,
  DeletePreviewModel,
  ProductStatusModel,
  PurgePreviewModel,
  AdminBannerPageModel,
  AdminCategoryPageModel,
  AdminCollectionPageModel,
  AdminProductFormDataModel,
  AdminMerchantOptionModel,
  AdminProductHeaderModel,
  AdminProductStockMovementsModel,
  AdminSkuStockDetailModel,
  AdminStockSkuModel,
  ExchangeRateHistoryRowModel,
  ExchangeRateSyncResultModel,
} from './admin.models';
import { AdminRateSyncService } from './admin.rate-sync.service';
import { AdminUsersService } from './admin.users.service';
import { AdminMerchantStatsService } from './admin.merchant-stats';
import { AdminProductStatsService } from './admin.product-stats';
import { FeeWaiverService } from '../orders/fee-waiver.service';
import { FeeWaiverModel } from './fee-waiver.model';
import { AdminCatalogService } from './admin.catalog.service';
import { AdminAccessService } from './admin.access.service';
import { AdminMutationsService } from './admin.mutations.service';
import { AdminCrudService } from './admin.crud.service';
import { AdminContentService } from './admin.content.service';
import { AdminProductService } from './admin.product.service';
import { AdminActivityService } from './admin.activity.service';
import { ProductStatusService } from '../catalog/product-status.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { AuthzService } from '../authz/authz.service';
import { WalletService } from '../wallet/wallet.service';
import { InvoicesService } from '../invoices/invoices.service';
import type { BankAccountListArgs } from '../invoices/invoices.models';
import type { WalletTxnListArgs } from '../wallet/wallet.models';
import { TraderWalletService } from '../trader-wallet/trader-wallet.service';
import type { TraderWalletTxnListArgs } from '../trader-wallet/trader-wallet.models';
import {
  CASCADE_PLANS,
  isEntityKey,
  type EntityKey,
} from '../soft-delete/cascade-plan';
import { detailsText } from '../wallet/manual-txn';
import { AppException } from '../common/errors/app.exception';

/**
 * A content id from a URL segment, validated before it is parsed.
 *
 * `Number("abc")` is `NaN`, which Prisma would happily send to MySQL as a
 * comparison that matches nothing — so the failure would surface as an empty
 * result rather than a bad request. Rejecting it here makes a typo'd URL answer
 * the same "does not exist" a real miss does.
 */
function contentId(id: string, entity: string): number {
  if (!/^\d+$/.test(id)) {
    throw AppException.notFound(`That ${entity} does not exist.`);
  }
  return Number(id);
}
import {
  AdminExportService,
  type ExportChunk,
  type ExportColumn,
  type ExportFetcher,
  type ExportSheet,
  type ExportExt,
} from './admin.export.service';
import { absoluteMediaUrl, productPublicUrl } from '../common/public-urls';
import { PdfDocumentService } from '../export/pdf-document.service';
import { describeWindow, resolveDateWindow } from './admin.util';
import {
  SHOPIFY_COLUMNS,
  toCsv,
  toInventoryCsv,
  toShopifyRows,
  toXml,
  variantLabel,
  type ShopifyFormat,
  type ShopifyProduct,
} from './shopify-export';
import {
  EASYORDER_COLUMNS,
  LIGHTFUNNELS_COLUMNS,
  rowsToCsv,
  rowsToJson,
  rowsToXls,
  rowsToXml,
  toEasyOrderRows,
  toLightFunnelsRows,
} from './platform-export';

type ExportPlatform = 'shopify' | 'easyorder' | 'lightfunnels';

/**
 * Every admin list and its export, behind one guard pair.
 *
 * `@Permissions` is per-query, never per-module: "can see the Users page" and
 * "can see the Roles page" are different grants, and a module-level guard would
 * collapse them into one. The frontend hides what the user cannot reach, but
 * hiding is a courtesy — this is the enforcement.
 */
/** Export totals row: only approved wallet rows are summed (rejected stay listed). */
const APPROVED_ONLY = { key: 'status', value: 'approved' } as const;

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class AdminResolver {
  constructor(
    private readonly users: AdminUsersService,
    private readonly merchantStats: AdminMerchantStatsService,
    private readonly productStats: AdminProductStatsService,
    private readonly catalog: AdminCatalogService,
    private readonly access: AdminAccessService,
    private readonly exports: AdminExportService,
    private readonly writes: AdminMutationsService,
    private readonly crud: AdminCrudService,
    private readonly content: AdminContentService,
    private readonly products: AdminProductService,
    private readonly status: ProductStatusService,
    private readonly archive: SoftDeleteService,
    private readonly activity: AdminActivityService,
    private readonly authz: AuthzService,
    private readonly wallet: WalletService,
    private readonly invoices: InvoicesService,
    private readonly rateSync: AdminRateSyncService,
    private readonly feeWaiver: FeeWaiverService,
    private readonly scope: MerchantScopeService,
    private readonly pdf: PdfDocumentService,
    private readonly traderWallet: TraderWalletService,
  ) {}

  /**
   * 127 — the caller's agency merchant ids (sorted strings) when it holds
   * `products.viewAgency` AND its agency is active; otherwise null.
   */
  private async agencyProductScope(
    me: AuthContextUser,
  ): Promise<string[] | null> {
    const held = await this.authz.getEffectivePermissions(me.id);
    if (!held.has('products.viewAgency')) return null;
    const sc = await this.scope.resolve(
      me.id,
      {
        all: 'products.viewAll',
        agency: 'products.viewAgency',
        self: 'products.view',
      },
      held,
    );
    return sc.kind === 'agency' ? sc.ids.map(String).sort() : null;
  }

  /** Reject an unknown entity before it reaches a cascade plan lookup. */
  private entityKey(v: string): EntityKey {
    if (!isEntityKey(v)) {
      throw AppException.validation(`Unknown section "${v}".`);
    }
    return v;
  }

  /**
   * The `.manage` grant that owns this entity.
   *
   * Archiving is a per-section privilege even though ONE mutation serves every
   * section — the guard just cannot be a static decorator, because the required
   * permission is only knowable from the argument.
   */
  private static readonly MANAGE_GRANT: Record<EntityKey, string> = {
    // Archiving an order is its own supervisory act — a dedicated grant, not
    // `orders.manage` (legacy) or a status permission. Single and bulk both ride
    // it; the money-settled block lives in the cascade plan.
    order: 'orders.delete',
    country: 'countries.delete',
    city: 'cities.delete',
    area: 'areas.delete',
    lane: 'shippingLanes.manage',
    category: 'categories.manage',
    collection: 'collections.manage',
    banner: 'banners.manage',
    // Retiring a product takes its offers and SKUs down in one cascade batch —
    // a different decision from editing one, hence a different grant.
    product: 'products.delete',
    offer: 'products.delete',
    // Same grant as OFFER: retiring one SKU on its own from the Services/
    // wholesale tab is the same tier of decision as retiring the offer it
    // belongs to, not the routine `products.skus` edit grant.
    sku: 'products.delete',
    serviceRequest: 'service-requests.manage',
    // `.manage` and not a dedicated archive grant: a merchant archiving his own
    // connection is the ordinary way to retire a store, and the ownership check
    // in IntegrationsService is what keeps it to HIS rows. Staff reach other
    // merchants' rows through `integrations.viewAll`, not through this key.
    integration: 'integrations.manage',
    // Archiving a landing page takes a LIVE URL off the public web while ads
    // may still be pointing at it — a staff act, so its own grant rather than
    // `landing-pages.manage` (which every merchant holds for his own pages).
    landingPage: 'landing-pages.delete',
    role: 'roles.manage',
    permission: 'permissions.manage',
    user: 'users.manage',
  };

  private async requireManage(
    me: AuthContextUser,
    entity: EntityKey,
  ): Promise<void> {
    const needed = AdminResolver.MANAGE_GRANT[entity];
    if (!(await this.authz.hasAll(me.id, [needed]))) {
      throw AppException.forbidden(
        `Archiving a ${CASCADE_PLANS[entity].label.toLowerCase()} requires ${needed}.`,
      );
    }
  }

  // ── Lists ──────────────────────────────────────────────────────────────────

  @Query(() => AdminUserPageModel)
  @Permissions('users.view')
  adminUsers(
    @Args() args: AdminUsersArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminUserPageModel> {
    return this.users.list(args, me.id);
  }

  /** Orders, stock movement and selling price for one page of Products Stats. */
  @Query(() => [AdminProductStatsModel])
  @Permissions('products.view', 'reports.view')
  adminProductStats(
    @Args('ids', { type: () => [Int] }) ids: number[],
    @Args('allTime', { type: () => Boolean, defaultValue: false })
    allTime: boolean,
  ): Promise<AdminProductStatsModel[]> {
    if (ids.length > 200 || !ids.every((i) => i > 0)) {
      throw AppException.validation('Invalid product ids.');
    }
    return this.productStats.stats(ids, allTime);
  }

  /** Filtering or sorting on order data reveals it, so it needs the grant. */
  private async assertActivityAccess(
    args: AdminProductsArgs,
    viewerId: bigint,
  ): Promise<void> {
    if (
      AdminCatalogService.usesActivity(args) &&
      !(await this.authz.hasAll(viewerId, ['reports.view']))
    ) {
      throw AppException.forbidden();
    }
  }

  /** Order activity for the merchants on one page of the Merchants list. */
  @Query(() => [AdminMerchantStatsModel])
  @Permissions('users.view', 'reports.view')
  adminMerchantStats(
    @Args('ids', { type: () => [ID] }) ids: string[],
    @Args('allTime', { nullable: true }) allTime?: boolean,
  ): Promise<AdminMerchantStatsModel[]> {
    // One page of the list, never more.
    if (ids.length > 200 || !ids.every((i) => /^\d{1,18}$/.test(i))) {
      throw AppException.validation('Invalid merchant ids.');
    }
    return this.merchantStats.stats(ids, allTime ?? false);
  }

  /** Merchants under each of the account managers on one page. */
  @Query(() => [AdminManagedCountModel])
  @Permissions('users.view')
  adminManagedCounts(
    @Args('ids', { type: () => [ID] }) ids: string[],
  ): Promise<AdminManagedCountModel[]> {
    if (ids.length > 200 || !ids.every((i) => /^\d{1,18}$/.test(i))) {
      throw AppException.validation('Invalid user ids.');
    }
    return this.users.managedCounts(ids);
  }

  /**
   * ONE user, for the create/edit form now that it lives on its own route
   * rather than in a modal over the table.
   *
   * `users.view`, not `users.manage`: this is a read. The form that consumes it
   * is behind `users.manage`, and `adminSaveUser` enforces that on the write —
   * gating the READ on manage would mean the only way to look at a user's
   * record is to be able to change it.
   */
  @Query(() => AdminUserRowModel)
  @Permissions('users.view')
  adminUser(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminUserRowModel> {
    // Guarded rather than passed straight to `BigInt`, which throws a raw
    // SyntaxError on anything non-numeric — a typo'd URL segment would surface
    // as a 500 instead of "that user does not exist".
    if (!/^\d+$/.test(id)) {
      throw AppException.notFound('That user does not exist.');
    }
    return this.users.one(BigInt(id), me.id);
  }

  /**
   * ONE user's ABAC overrides — the permission ids granted on top of their
   * roles. `users.view`, matching `adminUser`: this is the read half of the
   * Access tab, and `adminSetUserPermissionOverrides` enforces `.manage` on
   * the write.
   */
  @Query(() => [ID])
  @Permissions('users.view')
  adminUserPermissionOverrides(
    @Args('userId', { type: () => ID }) userId: string,
  ): Promise<string[]> {
    if (!/^\d+$/.test(userId)) {
      throw AppException.notFound('That user does not exist.');
    }
    return this.users.permissionOverrides(BigInt(userId));
  }

  /** 122 — the account's free-of-fees grant (Access tab). Read: users.view. */
  @Query(() => FeeWaiverModel)
  @Permissions('users.view')
  adminUserFeeWaiver(
    @Args('userId', { type: () => ID }) userId: string,
  ): Promise<FeeWaiverModel> {
    if (!/^\d+$/.test(userId)) {
      throw AppException.notFound('That user does not exist.');
    }
    return this.feeWaiver.get(BigInt(userId));
  }

  /** 122 — set the account's grant. `limit` is the TOTAL free orders; used ones stay used. users.manage. */
  @Mutation(() => FeeWaiverModel)
  @Permissions('users.manage')
  adminSetUserFeeWaiver(
    @Args('userId', { type: () => ID }) userId: string,
    @Args('enabled') enabled: boolean,
    @Args('limit', { type: () => Int }) limit: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<FeeWaiverModel> {
    if (!/^\d+$/.test(userId)) {
      throw AppException.notFound('That user does not exist.');
    }
    return this.feeWaiver.set(BigInt(userId), enabled, limit, me.id);
  }

  @Query(() => AdminProductPageModel)
  @Permissions('products.view')
  async adminProducts(
    @Args() args: AdminProductsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminProductPageModel> {
    // A MERCHANT sees only his own products, exactly the way a merchant sees
    // only his own orders: the scope is forced server-side, never trusted from
    // the client. "His product" = has ≥1 live wholesale SKU of his — the same
    // definition the `merchantId` filter already uses — so this just pins that
    // filter to the caller and ignores whatever `merchantId` he sent. Staff
    // callers are unaffected: `merchantId` stays whatever the filter panel set.
    // 127 — an agency sees its merchants' products (own-SKU owners + their
    // dropshipping picks). Never trusted from the client: always overwritten.
    args.agencyMerchantIds = (await this.agencyProductScope(me)) ?? undefined;
    if (args.agencyMerchantIds) {
      args.savedByMerchantId = undefined;
    } else if (await this.isMerchantCaller(me.id)) {
      args.merchantId = me.id.toString();
      // My Products also lists the Dropshipping products he picked.
      args.savedByMerchantId = me.id.toString();
    } else {
      args.savedByMerchantId = undefined;
    }
    await this.assertActivityAccess(args, me.id);
    const page = await this.catalog.products(args);
    // The cached page carries only the creator's id; the label depends on the
    // viewer's `users.viewPii`, so it is resolved here, per request, and the
    // cached object is never mutated.
    const labels = await this.products.creatorLabels(
      page.rows.map((r) => r.createdById),
      me.id,
    );
    return {
      ...page,
      rows: page.rows.map((r) => ({
        ...r,
        createdByLabel: r.createdById ? labels.get(r.createdById) : undefined,
      })),
    };
  }

  /**
   * Storefront path (`/p/<token>`) for the unlisted view of an approved-but-
   * hidden product. Staff get the platform link; a merchant gets one bound to
   * his own id, and only for a product he is attached to.
   */
  @Query(() => String)
  @Permissions('products.view')
  async adminProductPrivateLink(
    @Args('productId', { type: () => Int }) productId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    const merchant = (await this.isMerchantCaller(me.id)) ? me.id : null;
    return this.catalog.privateLinkPath(productId, merchant);
  }

  /**
   * True for a merchant-tier caller: holds `products.request` (the merchant
   * add/edit-by-review grant) and NOT `products.manage` (the staff grant that
   * writes a live product row). One cached permission read.
   */
  private async isMerchantCaller(userId: bigint): Promise<boolean> {
    const perms = await this.authz.getEffectivePermissions(userId);
    return perms.has('products.request') && !perms.has('products.manage');
  }

  /**
   * "Services Requests" — the leads the catalog Services tab captures. Admin
   * surface only: `service-requests.view` is not in any merchant role, and the
   * storefront form is a non-auth public surface, so there is no per-merchant
   * scoping to apply here the way `adminProducts` does.
   */
  @Query(() => AdminServiceRequestPageModel)
  @Permissions('service-requests.view')
  adminServiceRequests(
    @Args() args: AdminServiceRequestsArgs,
  ): Promise<AdminServiceRequestPageModel> {
    return this.catalog.serviceRequests(args);
  }

  @Query(() => AdminCountryPageModel)
  @Permissions('countries.view')
  adminCountries(
    @Args() args: AdminCountriesArgs,
  ): Promise<AdminCountryPageModel> {
    return this.catalog.countries(args);
  }

  @Query(() => AdminCityPageModel)
  @Permissions('cities.view')
  adminCities(@Args() args: AdminCitiesArgs): Promise<AdminCityPageModel> {
    return this.catalog.cities(args);
  }

  @Query(() => AdminAreaPageModel)
  @Permissions('areas.view')
  adminAreas(@Args() args: AdminAreasArgs): Promise<AdminAreaPageModel> {
    return this.catalog.areas(args);
  }

  /**
   * ONE country, for the three edit screens (identity, currency, fees) that
   * moved off one combined dialog. `.view`, not `.manage` — a read is not
   * gated behind the write permission any of the three save mutations already
   * enforce on their own.
   */
  @Query(() => AdminCountryDetailModel)
  @Permissions('countries.view')
  adminCountry(
    @Args('id', { type: () => Int }) id: number,
  ): Promise<AdminCountryDetailModel> {
    return this.catalog.country(id);
  }

  @Query(() => AdminLanePageModel)
  @Permissions('countries.view')
  adminShippingLanes(
    @Args() args: AdminLanesArgs,
  ): Promise<AdminLanePageModel> {
    return this.catalog.lanes(args);
  }

  // ── Traders / Sellers ──────────────────────────────────────────────────────

  @Query(() => AdminTraderPageModel)
  @Permissions('traders.view')
  adminTraders(@Args() args: AdminTradersArgs): Promise<AdminTraderPageModel> {
    return this.catalog.traders(args);
  }

  @Mutation(() => Int)
  @Permissions('traders.manage')
  adminSaveTrader(@Args('input') input: TraderInput): Promise<number> {
    return this.writes.saveTrader(input);
  }

  /**
   * The SKU form's lane dropdown. Separate from the list because it answers a
   * different question — "what may I choose", not "what exists" — and returning
   * inactive lanes to a picker would offer options the FK then rejects.
   */
  @Query(() => [AdminLaneOriginModel])
  @Permissions('products.view')
  adminLanesInto(
    @Args('countryId', { type: () => Number }) countryId: number,
  ): Promise<AdminLaneOriginModel[]> {
    return this.catalog.lanesInto(countryId);
  }

  @Query(() => AdminRolePageModel)
  @Permissions('roles.view')
  adminRoles(@Args() args: AdminRolesArgs): Promise<AdminRolePageModel> {
    return this.access.roles(args);
  }

  /** ONE role, for the Permissions page — see `AdminAccessService.role`. */
  @Query(() => AdminRoleRowModel)
  @Permissions('roles.view')
  adminRole(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<AdminRoleRowModel> {
    if (!/^\d+$/.test(id)) {
      throw AppException.notFound('That role does not exist.');
    }
    return this.access.role(BigInt(id));
  }

  @Query(() => AdminPermissionPageModel)
  @Permissions('permissions.view')
  adminPermissions(
    @Args() args: AdminPermissionsArgs,
  ): Promise<AdminPermissionPageModel> {
    return this.access.permissions(args);
  }

  // ── Content sections ───────────────────────────────────────────────────────

  @Query(() => AdminCategoryPageModel)
  @Permissions('categories.view')
  adminCategories(
    @Args() args: AdminContentArgs,
  ): Promise<AdminCategoryPageModel> {
    return this.content.categories(args);
  }

  @Query(() => AdminCollectionPageModel)
  @Permissions('collections.view')
  adminCollections(
    @Args() args: AdminContentArgs,
  ): Promise<AdminCollectionPageModel> {
    return this.content.collections(args);
  }

  @Query(() => AdminBannerPageModel)
  @Permissions('banners.view')
  adminBanners(@Args() args: AdminContentArgs): Promise<AdminBannerPageModel> {
    return this.content.banners(args);
  }

  // ── Filter option sources ──────────────────────────────────────────────────

  /*
    ONE RECORD, for the create/edit forms that moved off modals onto their own
    routes. Reads are gated on `.view`, not `.manage`: the form behind them is
    permission-gated and the write is enforced by its own mutation — requiring
    `manage` to READ would mean the only way to look at a record is to be able
    to change it.

    Ids are guarded before `Number`/`BigInt` so a typo'd URL segment answers
    "does not exist" instead of throwing a raw parse error as a 500.
  */

  @Query(() => AdminCategoryRowModel)
  @Permissions('categories.view')
  adminCategory(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<AdminCategoryRowModel> {
    return this.content.category(contentId(id, 'category'));
  }

  @Query(() => AdminCollectionRowModel)
  @Permissions('collections.view')
  adminCollection(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<AdminCollectionRowModel> {
    return this.content.collection(contentId(id, 'collection'));
  }

  @Query(() => AdminBannerRowModel)
  @Permissions('banners.view')
  adminBanner(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<AdminBannerRowModel> {
    return this.content.banner(contentId(id, 'banner'));
  }

  @Query(() => [RoleOptionModel])
  @Permissions('users.view')
  adminRoleOptions(): Promise<RoleOptionModel[]> {
    return this.access.roleOptions();
  }

  /** Staff who may be picked as an account manager — the Assign dialog's list. */
  @Query(() => [AccountManagerOptionModel])
  @Permissions('users.assignManager')
  adminAccountManagerOptions(): Promise<AccountManagerOptionModel[]> {
    return this.users.accountManagerOptions();
  }

  @Query(() => [String])
  @Permissions('permissions.view')
  adminPermissionGroups(): Promise<string[]> {
    return this.access.permissionGroups();
  }

  // ── Mutations ──────────────────────────────────────────────────────────────
  //
  // Each write is guarded by the `.manage` counterpart of the `.view` grant on
  // its list. Read and write are separate permissions on purpose: "can see the
  // countries table" and "can change an exchange rate" are not the same trust,
  // and collapsing them is how a support agent ends up able to reprice a market.

  /** The Exchange Rates screen's own write — currency, symbol, rate. */
  @Mutation(() => Boolean)
  @Permissions('exchangeRates.manage')
  async adminUpdateCountryCurrency(
    @Args('input') input: UpdateCountryCurrencyInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.writes.updateCountryCurrency({ ...input, actorId: me.id });
    return true;
  }

  /** "Sync rates" button — pull the live rates now and apply what moved. */
  @Mutation(() => ExchangeRateSyncResultModel)
  @Permissions('exchangeRates.manage')
  adminSyncExchangeRates(
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExchangeRateSyncResultModel> {
    return this.rateSync.run('sync', me.id);
  }

  /**
   * Rate history, newest first. `countryId` omitted = every country (the page
   * level History button); set = one row's History dialog. Cursor-free `limit`
   * is enough here: the table gains <= ~18 rows a day, and 200 is months.
   */
  @Query(() => [ExchangeRateHistoryRowModel])
  @Permissions('exchangeRates.manage')
  adminExchangeRateHistory(
    @Args('countryId', { type: () => Int, nullable: true }) countryId?: number,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ): Promise<ExchangeRateHistoryRowModel[]> {
    return this.rateSync.history(countryId, limit);
  }

  /** The Shipping Lanes screen's own write — delivery + call-center fee. */
  @Mutation(() => Boolean)
  @Permissions('shippingLanes.manage')
  async adminUpdateCountryFees(
    @Args('input') input: UpdateCountryFeesInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.writes.updateCountryFees({ ...input, actorId: me.id });
    return true;
  }

  @Mutation(() => Int)
  @Permissions('shippingLanes.manage')
  adminUpsertLane(@Args('input') input: UpsertLaneInput): Promise<number> {
    return this.writes.upsertLane(input);
  }

  /**
   * "Services Requests" — move a lead through its status, and/or set the
   * internal note. `service-requests.manage` (the same grant Archive uses for
   * this entity), not `.view`.
   */
  @Mutation(() => Boolean)
  @Permissions('service-requests.manage')
  async adminUpdateServiceRequest(
    @Args('input') input: ServiceRequestUpdateInput,
  ): Promise<boolean> {
    await this.writes.updateServiceRequest(input);
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('shippingLanes.manage')
  async adminDeleteLane(
    @Args('id', { type: () => Int }) id: number,
  ): Promise<boolean> {
    await this.writes.deleteLane(id);
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('roles.manage')
  async adminDeleteRole(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.writes.deleteRole(BigInt(id), me.id);
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('permissions.manage')
  async adminDeletePermission(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.writes.deletePermission(BigInt(id), me.id);
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('users.manage')
  async adminSetUserRoles(
    @Args('input') input: SetUserRolesInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.writes.setUserRoles({
      userId: BigInt(input.userId),
      roleIds: input.roleIds.map((r) => BigInt(r)),
      primaryRoleId: input.primaryRoleId
        ? BigInt(input.primaryRoleId)
        : undefined,
      actorId: me.id,
    });
    return true;
  }

  // ── Create / edit, one mutation per section ────────────────────────────────
  //
  // Each is guarded by the `.manage` counterpart of its list's `.view` grant.
  // Read and write stay separate permissions: "can see the countries table" and
  // "can add a country" are not the same trust, and collapsing them is how a
  // support agent ends up able to reprice a market.
  //
  // Every mutation returns the id, so the client can navigate straight to what
  // it just created without a second round trip to find it.

  @Mutation(() => Int)
  @Permissions('countries.create')
  adminCreateCountry(
    @Args('input') input: CountryInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    if (input.id) throw new Error('Use adminEditCountry for an existing row');
    return this.crud.saveCountry(input, me.id);
  }

  @Mutation(() => Int)
  @Permissions('countries.edit')
  adminEditCountry(
    @Args('input') input: CountryInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    if (!input.id) throw new Error('Use adminCreateCountry for a new row');
    return this.crud.saveCountry(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('cities.create')
  adminCreateCity(
    @Args('input') input: CityInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    if (input.id) throw new Error('Use adminEditCity for an existing row');
    return this.crud.saveCity(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('cities.edit')
  adminEditCity(
    @Args('input') input: CityInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    if (!input.id) throw new Error('Use adminCreateCity for a new row');
    return this.crud.saveCity(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('areas.create')
  adminCreateArea(
    @Args('input') input: AreaInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    if (input.id) throw new Error('Use adminEditArea for an existing row');
    return this.crud.saveArea(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('areas.edit')
  adminEditArea(
    @Args('input') input: AreaInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    if (!input.id) throw new Error('Use adminCreateArea for a new row');
    return this.crud.saveArea(input, me.id);
  }

  @Mutation(() => Int)
  @Permissions('categories.manage')
  adminSaveCategory(
    @Args('input') input: CategoryInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.crud.saveCategory(input, me.id);
  }

  @Mutation(() => Int)
  @Permissions('collections.manage')
  adminSaveCollection(
    @Args('input') input: CollectionInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.crud.saveCollection(input, me.id);
  }

  @Mutation(() => Int)
  @Permissions('banners.manage')
  adminSaveBanner(
    @Args('input') input: BannerInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.crud.saveBanner(input, me.id);
  }

  @Mutation(() => Int)
  @Permissions('shippingLanes.manage')
  adminSaveLane(
    @Args('input') input: LaneInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.crud.saveLane(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('roles.manage')
  adminSaveRole(
    @Args('input') input: RoleInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.crud.saveRole(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('permissions.manage')
  adminSavePermission(
    @Args('input') input: PermissionInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.crud.savePermission(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('users.manage')
  adminSaveUser(
    @Args('input') input: UserInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.crud.saveUser(input, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('users.manage')
  async adminSetUserPassword(
    @Args('input') input: AdminSetPasswordInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.crud.setUserPassword(input.userId, input.newPassword, me.id);
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('users.manage')
  adminSetUserPermissionOverrides(
    @Args('userId', { type: () => ID }) userId: string,
    @Args('permissionIds', { type: () => [ID] }) permissionIds: string[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.crud.setUserPermissionOverrides(userId, permissionIds, me.id);
  }

  /**
   * The account kill-switch. Its OWN permission (`users.setStatus`), not
   * `users.manage`: "disable this account right now" is a sharper, more
   * dangerous act than editing a profile, and is routinely delegated to
   * support/ops without handing over the whole user-edit form.
   */
  /**
   * Bulk "Assign / Unassign account manager" from the Users list. `managerId`
   * null clears it. Returns how many rows actually changed (non-merchant
   * selections are skipped). `users.assignManager` — the same grant that makes
   * a user eligible to BE an account manager.
   */
  @Mutation(() => Int)
  @Permissions('users.assignManager')
  adminAssignAccountManager(
    @Args('input') input: AssignAccountManagerInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.crud.assignAccountManager(
      me.id,
      input.userIds.map((s) => BigInt(s)),
      input.managerId ? BigInt(input.managerId) : null,
    );
  }

  @Mutation(() => Boolean)
  @Permissions('users.setStatus')
  adminSetUserActive(
    @Args('userId', { type: () => ID }) userId: string,
    @Args('active', { type: () => Boolean }) active: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.crud.setUserActive(userId, active, me.id);
  }

  /**
   * "Access Link" — mint a 5-minute, single-use URL that logs its holder
   * straight into `userId`'s account. Returns the full clipboard URL.
   *
   * `users.accessLink` is seeded onto `developer` + `super-admin` ONLY — this
   * is impersonation, the narrowest grant in the vocabulary. The service also
   * refuses self, a target that outranks the caller, and a disabled/banned
   * target (re-enable it first).
   */
  @Mutation(() => String)
  @Permissions('users.accessLink')
  adminMintAccessLink(
    @Args('userId', { type: () => ID }) userId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.crud.mintAccessLink(userId, me.id);
  }

  // ── Product create / edit ──────────────────────────────────────────────────
  //
  // ONE query paints the whole form: the product (when editing) plus the
  // category, country and lane options every step needs. Fetching the lookups
  // per step would make each "next" click wait on a round trip for data that
  // does not change while the form is open.

  // `products.view`, not `.manage`: this one query also feeds the markets page,
  // whose user may hold `products.skus` and nothing else. Reading is uniform
  // across the product's tabs — see the note above the dedicated pages below.
  @Query(() => AdminProductFormDataModel)
  @Permissions('products.view')
  adminProductForm(
    @CurrentUser() me: AuthContextUser,
    @Args('productId', { type: () => Int, nullable: true }) productId?: number,
  ): Promise<AdminProductFormDataModel> {
    return this.products.form(productId ?? undefined, me.id);
  }

  /** Server-searched merchants for the Services "Add a SKU" picker. */
  @Query(() => [AdminMerchantOptionModel])
  @Permissions('products.view')
  adminProductMerchants(
    @CurrentUser() me: AuthContextUser,
    @Args('search', { type: () => String, nullable: true }) search?: string,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ): Promise<AdminMerchantOptionModel[]> {
    return this.products.searchMerchants(search, limit, me.id);
  }

  /**
   * Product + offers + SKUs in one transaction.
   *
   * `status` is deliberately absent from the input: marketplace visibility
   * moves only through the approval workflow below, so an edit cannot smuggle a
   * product past a gate it has not passed.
   */
  @Mutation(() => Int)
  @Permissions('products.view')
  async adminSaveProduct(
    @Args('input') input: ProductInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    // Two doors into ONE mutation. Staff hold `products.manage` — writes a live
    // row and drives the approval pipeline by hand. A MERCHANT holds
    // `products.request` instead: he edits the SAME tree, but `save()` forces
    // it to Wholesale / his own SKUs / no stock, and drops the product back to
    // the first review gate on every edit. `@Permissions` is AND-only, so the
    // OR is resolved here rather than by the decorator (`products.view` on the
    // decorator is the floor — both callers have it).
    const perms = await this.authz.getEffectivePermissions(me.id);
    const canManage = perms.has('products.manage');
    const isMerchant = !canManage && perms.has('products.request');
    if (!canManage && !isMerchant) throw AppException.forbidden();
    // An ACTIVE agency may act as one of ITS merchants: same merchant-shaped
    // save, owned by that merchant. Never trusted — asserted against the scope.
    let ownerId = me.id;
    if (
      isMerchant &&
      input.merchantId &&
      input.merchantId !== me.id.toString()
    ) {
      const sc = await this.scope.resolve(me.id, {
        all: 'products.viewAll',
        agency: 'products.viewAgency',
        self: 'products.view',
      });
      if (sc.kind !== 'agency') throw AppException.forbidden();
      const target = BigInt(input.merchantId);
      assertMember(sc, target, 'Merchant');
      ownerId = target;
    }
    return this.products.save(input, me.id, isMerchant, ownerId);
  }

  // ── The product's dedicated pages ──────────────────────────────────────────
  //
  // `adminProductForm`/`adminSaveProduct` above remain the CREATE wizard, whole
  // tree in one transaction. Once the product exists it is edited through the
  // three narrow operations below, one per page, one grant each:
  //
  //   information   products.manage    adminSaveProductContent
  //   markets/SKUs  products.skus      adminSaveProductMarkets  (+ .pricing, .stock)
  //   stock         products.stock     adminAdjustSkuStock
  //
  // Reading is `products.view` throughout: whoever may see a product may see
  // its markets and its stock levels. The split is about who may CHANGE what,
  // and a per-page read grant would only produce tab bars with holes in them.

  /**
   * The header the product layout paints once and hands to every tab.
   * `products.view` because it is strictly less than what the list already
   * shows for the same product.
   */
  @Query(() => AdminProductHeaderModel)
  @Permissions('products.view')
  adminProductHeader(
    @Args('productId', { type: () => Int }) productId: number,
  ): Promise<AdminProductHeaderModel> {
    return this.products.header(productId);
  }

  /** Page 1 — information only. Cannot express a price, a market or a unit. */
  @Mutation(() => Int)
  @Permissions('products.manage')
  adminSaveProductContent(
    @Args('input') input: ProductContentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.products.saveContent(input, me.id);
  }

  /**
   * Page 2 — markets, variants, SKUs, prices.
   *
   * TWO grants, because the page is one form serving two trusts: `products.skus`
   * to be here at all, `products.pricing` for the money fields. The second is
   * resolved to a boolean and passed down rather than checked with a decorator
   * — a decorator can only answer "may this call happen", and the real question
   * is "may these FIELDS move", which the service answers by discarding the
   * ones the caller may not write. See `AdminProductService.stripPrices`.
   */
  @Mutation(() => Int)
  @Permissions('products.skus')
  async adminSaveProductMarkets(
    @Args('input') input: ProductMarketsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    // Two secondary grants resolved to booleans and passed down, for the same
    // reason `canPrice` already is: the decorator answers "may this call
    // happen", these answer "may these FIELDS move" — which the service
    // enforces by discarding the ones the caller may not write.
    const [canPrice, canStock] = await Promise.all([
      this.authz.hasAll(me.id, ['products.pricing']),
      this.authz.hasAll(me.id, ['products.stock']),
    ]);
    return this.products.saveMarkets(input, me.id, canPrice, canStock);
  }

  /** Page 3's list — every SKU of a product with its real and displayed units. */
  @Query(() => [AdminStockSkuModel])
  @Permissions('products.view')
  async adminProductStock(
    @Args('productId', { type: () => Int }) productId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminStockSkuModel[]> {
    return this.products.stockList(
      productId,
      me.id,
      (await this.isMerchantCaller(me.id)) ? me.id : null,
    );
  }

  /**
   * Page 3's detail — one SKU and its REAL movement ledger, newest first.
   *
   * Merged from `order_stock_moves` and `activity_log` (`sku.stock_changed`);
   * `limit` bounds the window (default 60, hard cap 200) and `hasMore` says
   * whether older rows exist.
   */
  @Query(() => AdminSkuStockDetailModel)
  @Permissions('products.view')
  async adminSkuStock(
    @CurrentUser() me: AuthContextUser,
    @Args('productId', { type: () => Int }) productId: number,
    @Args('skuId', { type: () => ID }) skuId: string,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ): Promise<AdminSkuStockDetailModel> {
    return this.products.skuStock(
      productId,
      skuId,
      limit,
      me.id,
      (await this.isMerchantCaller(me.id)) ? me.id : null,
    );
  }

  /**
   * The outer Stock tab's ledger — the same merged movement source as
   * `adminSkuStock`, across every SKU of the product at once.
   */
  @Query(() => AdminProductStockMovementsModel)
  @Permissions('products.view')
  async adminProductStockMovements(
    @CurrentUser() me: AuthContextUser,
    @Args('productId', { type: () => Int }) productId: number,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ): Promise<AdminProductStockMovementsModel> {
    return this.products.productMovements(
      productId,
      limit,
      me.id,
      (await this.isMerchantCaller(me.id)) ? me.id : null,
    );
  }

  /**
   * Page 3's write. Returns the SKU as it now stands so the page renders the
   * committed truth rather than the value that was typed — those differ exactly
   * when it matters most.
   */
  @Mutation(() => AdminStockSkuModel)
  @Permissions('products.stock')
  adminAdjustSkuStock(
    @Args('productId', { type: () => Int }) productId: number,
    @Args('input') input: SkuStockInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminStockSkuModel> {
    return this.products.adjustStock(productId, input, me.id, { manual: true });
  }

  // ── Product approval workflow ──────────────────────────────────────────────
  //
  // Guarded by `products.view` only. The REAL authorisation is per-transition
  // and lives in ProductStatusService, because the permission required depends
  // on the gate the product is currently sitting at — which a decorator cannot
  // know. A reviewer who may not act simply gets an empty transition list.

  @Query(() => ProductStatusModel)
  @Permissions('products.view')
  adminProductStatus(
    @Args('productId', { type: () => Int }) productId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ProductStatusModel> {
    return this.status.transitionsFor(productId, me.id);
  }

  @Mutation(() => String)
  @Permissions('products.view')
  adminTransitionProduct(
    @Args('input') input: ProductTransitionInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.status.transition(input.productId, input.to, me.id, input.note);
  }

  /**
   * Direct publish — a second, standalone door to `accepted_admin` alongside
   * the gate-by-gate `adminTransitionProduct` above. Gated by `products.publish`
   * itself, unlike the gate transitions above (which are gated by `products.view`
   * and rely on `ProductStatusService` to check the REAL, per-transition
   * permission) — a direct publish has exactly one caller-facing rule, so the
   * decorator IS the whole check.
   */
  @Mutation(() => String)
  @Permissions('products.publish')
  adminPublishProduct(
    @Args('productId', { type: () => Int }) productId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.status.publishDirect(productId, me.id);
  }

  /**
   * Show / hide a product on the storefront listings — the `availability`
   * switch, which had no dashboard control until now. `products.manage`, not
   * `products.publish`: taking a product out of the aisles is an edit to how it
   * is merchandised, not a move past an approval gate (a hidden product is
   * still `accepted_admin`). Returns the resulting flag.
   */
  @Mutation(() => Boolean)
  @Permissions('products.manage')
  adminSetProductAvailability(
    @Args('productId', { type: () => Int }) productId: number,
    @Args('available', { type: () => Boolean }) available: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.status.setAvailability(productId, available, me.id);
  }

  // ── Archive / restore ──────────────────────────────────────────────────────
  //
  // "Delete" in this application means ARCHIVE. There is no hard-delete
  // mutation anywhere, for any section — see soft-delete/cascade-plan.ts.
  //
  // ONE mutation serves every section rather than eleven `deleteX` mutations.
  // The cascade rules live in the plans, so a per-section mutation would add
  // eleven places to forget a permission check while adding no behaviour.
  // The trade-off is that the guard cannot be a static `@Permissions` decorator
  // — the required grant depends on the `entity` argument — so it is enforced
  // explicitly below, which is why this resolver takes the user's permission
  // set rather than relying on the decorator alone.

  @Query(() => DeletePreviewModel)
  @Permissions('archive.view')
  adminArchivePreview(
    @Args('input') input: ArchiveInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<DeletePreviewModel> {
    return this.archive.preview(this.entityKey(input.entity), input.id);
  }

  @Mutation(() => ArchiveResultModel)
  async adminArchive(
    @Args('input') input: ArchiveInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ArchiveResultModel> {
    const entity = this.entityKey(input.entity);
    // Archiving a country is a `countries.manage` action, archiving a role is a
    // `roles.manage` action. Checked here because the needed grant is only
    // knowable from the argument.
    await this.requireManage(me, entity);
    const res = await this.archive.archive(entity, input.id, me.id);
    return { batchId: res.batchId, total: res.total, drift: [] };
  }

  /**
   * Bulk archive — the shared bulk-action bar's "Archive selected". Same
   * per-entity `.manage` gate as the single archive. Each selected root becomes
   * its OWN batch (see SoftDeleteService.archiveMany), so the Archive screen
   * lists them separately and each can be restored or force-deleted on its own
   * — or several at once via adminRestoreMany / adminPurgeMany. `batchId` here
   * is the first of the N created; `total` is rows across all of them.
   */
  @Mutation(() => ArchiveResultModel)
  async adminArchiveMany(
    @Args('input') input: ArchiveManyInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ArchiveResultModel> {
    const entity = this.entityKey(input.entity);
    await this.requireManage(me, entity);
    const res = await this.archive.archiveMany(entity, input.ids, me.id);
    return { batchId: res.batchIds[0] ?? '', total: res.total, drift: [] };
  }

  @Mutation(() => ArchiveResultModel)
  @Permissions('archive.restore')
  async adminRestore(
    @Args('batchId') batchId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ArchiveResultModel> {
    const res = await this.archive.restore(batchId, me.id);
    return { batchId: res.batchId, total: res.total, drift: res.drift };
  }

  /**
   * Bulk restore — the Archive screen's "Restore selected". A sequential loop
   * over `adminRestore`, NOT one transaction: the selected batches are
   * unrelated, so a blocked one is reported in its `results` entry and the rest
   * still come back. Same `archive.restore` grant as the single version.
   */
  @Mutation(() => BulkArchiveOpSummaryModel)
  @Permissions('archive.restore')
  adminRestoreMany(
    @Args('batchIds', { type: () => [String] }) batchIds: string[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkArchiveOpSummaryModel> {
    return this.archive.restoreMany(batchIds, me.id);
  }

  // ── Force delete ───────────────────────────────────────────────────────────
  //
  // The only irreversible operation in this application, and the only one whose
  // permission is not implied by any other. `archive.purge` is deliberately NOT
  // granted by `*.manage`: being trusted to delete a country (reversible) is a
  // different level of trust from being able to destroy it (not).

  @Query(() => PurgePreviewModel)
  @Permissions('archive.purge')
  adminPurgePreview(
    @Args('batchId') batchId: string,
  ): Promise<PurgePreviewModel> {
    return this.archive.purgePreview(batchId);
  }

  @Mutation(() => ArchiveResultModel)
  @Permissions('archive.purge')
  async adminPurge(
    @Args('batchId') batchId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ArchiveResultModel> {
    const res = await this.archive.purge(batchId, me.id);
    return { batchId: res.batchId, total: res.total, drift: [] };
  }

  /**
   * Bulk force-delete — "Delete forever" on a multi-selection. Sequential loop
   * over `adminPurge`; a batch the database refuses (RESTRICT blocker, e.g. an
   * order line still pointing at the SKU) lands as `ok:false` with the reason
   * and never aborts the others. Same `archive.purge` grant.
   */
  @Mutation(() => BulkArchiveOpSummaryModel)
  @Permissions('archive.purge')
  adminPurgeMany(
    @Args('batchIds', { type: () => [String] }) batchIds: string[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkArchiveOpSummaryModel> {
    return this.archive.purgeMany(batchIds, me.id);
  }

  @Query(() => AdminArchivePageModel)
  @Permissions('archive.view')
  async adminArchiveList(
    @Args() args: AdminArchiveArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminArchivePageModel> {
    return this.archive.listBatches(
      args,
      await this.authz.hasAll(me.id, ['users.viewPii']),
    );
  }

  /**
   * The dashboard-wide audit trail — "Activity Logs" under Access Control.
   *
   * Read-only, hence a single `activity.view` grant and no mutation sibling:
   * nothing in the product edits an activity row (see AdminActivityService).
   */
  @Query(() => AdminActivityPageModel)
  @Permissions('activity.view')
  adminActivityLog(
    @Args() args: AdminActivityArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminActivityPageModel> {
    return this.activity.list(args, me.id);
  }

  /**
   * Users for the Activity Logs "User" filter — a server-searched typeahead so
   * the filter is a real account picker, not a free-text box. Same
   * `activity.view` grant as the log itself.
   */
  @Query(() => [AdminActivityActorModel])
  @Permissions('activity.view')
  adminActivityActors(
    @CurrentUser() me: AuthContextUser,
    @Args('search', { type: () => String, nullable: true }) search?: string,
  ): Promise<AdminActivityActorModel[]> {
    return this.activity.actorOptions(search ?? null, me.id);
  }

  // ── Export ─────────────────────────────────────────────────────────────────

  /**
   * Column sets live server-side, keyed by list.
   *
   * WHY THE SHEET IS WIDER THAN THE SCREEN
   * A list screen shows the ~8 columns that fit and matter at a glance. An
   * export is the other job: the row's full useful record, pulled into a tool
   * built for slicing it. So these sets deliberately carry fields the table
   * omits — both locales of a title, split fees, timestamps, the public link —
   * and an embedded thumbnail (`type: 'image'`), which the exporter downloads
   * and draws into the cell so the file opens with pictures, not URLs.
   *
   * The client still cannot choose columns. The set is keyed by `kind`, the
   * `kind` is bound to a permission, and PII stays redacted by the list service
   * (`users.viewPii`) before a row ever reaches the fetcher — the export is not
   * a wider door than the screen, only a fuller page through it.
   */
  private static readonly COLUMNS: Record<string, ExportColumn[]> = {
    users: [
      { key: 'id', label: 'ID', type: 'int', width: 9 },
      { key: 'username', label: 'Username', width: 22 },
      { key: 'firstName', label: 'First name', width: 16 },
      { key: 'lastName', label: 'Last name', width: 16 },
      { key: 'email', label: 'Email', width: 30 },
      { key: 'phone', label: 'Phone', width: 18 },
      { key: 'avatar', label: 'Avatar', type: 'image' },
      { key: 'roleNames', label: 'Roles', width: 28 },
      { key: 'status', label: 'Status', width: 12 },
      { key: 'active', label: 'Active', type: 'bool', width: 9 },
      {
        key: 'emailVerified',
        label: 'Email verified',
        type: 'bool',
        width: 13,
      },
      {
        key: 'phoneVerified',
        label: 'Phone verified',
        type: 'bool',
        width: 13,
      },
      { key: 'twoFactorEmail', label: '2FA email', type: 'bool', width: 10 },
      { key: 'overrideCount', label: 'Overrides', type: 'int', width: 10 },
      { key: 'countryCode', label: 'Country', width: 9 },
      { key: 'storeName', label: 'Store', width: 24 },
      { key: 'createdAt', label: 'Registered', type: 'date', width: 20 },
    ],
    products: [
      { key: 'id', label: 'ID', type: 'int', width: 9 },
      { key: 'titleEn', label: 'Title EN', width: 40 },
      { key: 'titleAr', label: 'Title AR', width: 40 },
      { key: 'productUrl', label: 'Product Link', width: 48 },
      { key: 'categoryName', label: 'Category', width: 22 },
      { key: 'markets', label: 'Markets', width: 34 },
      // First SKU only (drop-shipping first, then lowest id) — its stock and its
      // price. Every SKU is on the "SKUs" sheet.
      { key: 'skus', label: 'SKU', width: 28 },
      { key: 'availableUnits', label: 'Stock', type: 'int', width: 10 },
      { key: 'fromPrice', label: 'Price', type: 'number', width: 12 },
      { key: 'currencyCode', label: 'Currency', width: 10 },
      { key: 'supplyModel', label: 'Supply model', width: 16 },
      { key: 'status', label: 'Status', width: 14 },
      { key: 'createdAt', label: 'Created', type: 'date', width: 20 },
      { key: 'updatedAt', label: 'Modified', type: 'date', width: 20 },
    ],
    countries: [
      { key: 'code', label: 'Code', width: 8 },
      { key: 'name', label: 'Name EN', width: 24 },
      { key: 'nameAr', label: 'Name AR', width: 24 },
      { key: 'image', label: 'Image', type: 'image' },
      { key: 'currencyCode', label: 'Currency', width: 10 },
      { key: 'currencySymbol', label: 'Symbol', width: 8 },
      { key: 'exchangeRate', label: 'Rate per USD', type: 'number', width: 15 },
      { key: 'usdPerUnit', label: 'USD per unit', type: 'number', width: 15 },
      { key: 'deliveryFee', label: 'Delivery fee', type: 'number', width: 13 },
      { key: 'rtoFee', label: 'RTO fee', type: 'number', width: 12 },
      {
        key: 'callcenterFee',
        label: 'Call-center fee',
        type: 'number',
        width: 15,
      },
      {
        key: 'fulfillmentFee',
        label: 'Fulfillment fee',
        type: 'number',
        width: 15,
      },
      { key: 'productsCount', label: 'Products', type: 'int', width: 11 },
      {
        key: 'inboundLanes',
        label: 'Inbound lanes',
        type: 'int',
        width: 14,
      },
      { key: 'sortOrder', label: 'Sort', type: 'int', width: 7 },
      { key: 'active', label: 'Active', type: 'bool', width: 9 },
    ],
    lanes: [
      { key: 'countryCode', label: 'Destination', width: 14 },
      { key: 'countryName', label: 'Country', width: 24 },
      { key: 'originCodes', label: 'Ships from', width: 30 },
      { key: 'originCount', label: 'Origins', type: 'int', width: 10 },
      { key: 'unreachable', label: 'Unreachable', type: 'bool', width: 13 },
      {
        key: 'domesticMissing',
        label: 'No domestic lane',
        type: 'bool',
        width: 18,
      },
    ],
    roles: [
      { key: 'id', label: 'ID', type: 'int', width: 8 },
      { key: 'name', label: 'Role', width: 24 },
      { key: 'key', label: 'Key', width: 24 },
      { key: 'scope', label: 'Scope', width: 12 },
      { key: 'description', label: 'Description', width: 40 },
      { key: 'userCount', label: 'Users', type: 'int', width: 10 },
      {
        key: 'permissionCount',
        label: 'Permissions',
        type: 'int',
        width: 13,
      },
      { key: 'permissionGroups', label: 'Sections', width: 34 },
      { key: 'isSystem', label: 'System', type: 'bool', width: 10 },
      { key: 'createdAt', label: 'Created', type: 'date', width: 20 },
    ],
    permissions: [
      { key: 'key', label: 'Permission', width: 30 },
      { key: 'group', label: 'Section', width: 18 },
      { key: 'description', label: 'Description', width: 44 },
      { key: 'roleCount', label: 'Roles', type: 'int', width: 9 },
      { key: 'allowCount', label: 'User allows', type: 'int', width: 13 },
      { key: 'denyCount', label: 'User denies', type: 'int', width: 13 },
      { key: 'orphaned', label: 'Unused', type: 'bool', width: 10 },
    ],
    'trader-wallet-txn': [
      { key: 'id', label: 'ID', type: 'int', width: 10 },
      {
        key: 'createdAt',
        label: 'Date',
        type: 'date',
        width: 20,
        filter: true,
      },
      { key: 'label', label: 'Label', width: 26 },
      { key: 'orderId', label: 'Order ID', type: 'int', width: 14 },
      { key: 'countryName', label: 'Country', width: 18 },
      { key: 'status', label: 'Status', width: 12 },
      {
        key: 'qty',
        label: 'Pieces',
        type: 'int',
        width: 10,
        sumIf: APPROVED_ONLY,
      },
      // No sum: one wallet can hold several currencies. USD carries the total.
      { key: 'grossSrc', label: 'Amount', type: 'number', width: 14 },
      { key: 'currencyCode', label: 'Currency', width: 10 },
      { key: 'exchangeRate', label: 'Rate (per USD)', type: 'number', width: 14 },
      {
        key: 'grossBase',
        label: 'Amount USD',
        type: 'number',
        width: 14,
        sumIf: APPROVED_ONLY,
      },
      { key: 'note', label: 'Note', width: 34 },
      { key: 'detailsText', label: 'Details', width: 34 },
      { key: 'decidedAt', label: 'Decided', type: 'date', width: 20 },
    ],
    'wallet-txn': [
      { key: 'id', label: 'ID', type: 'int', width: 10 },
      {
        key: 'createdAt',
        label: 'Date',
        type: 'date',
        width: 20,
        filter: true,
      },
      { key: 'month', label: 'Month', width: 16, filter: true },
      { key: 'docType', label: 'Document', width: 14 },
      { key: 'kind', label: 'Kind', width: 14 },
      { key: 'label', label: 'Label', width: 26 },
      { key: 'orderId', label: 'Order ID', type: 'int', width: 14 },
      { key: 'orderReference', label: 'Reference', width: 20 },
      { key: 'product', label: 'Product', width: 34 },
      { key: 'epoch', label: 'Epoch', type: 'int', width: 8 },
      { key: 'status', label: 'Status', width: 12 },
      {
        key: 'codAmount',
        label: 'COD Amount',
        type: 'number',
        width: 14,
        sumIf: APPROVED_ONLY,
      },
      {
        key: 'productCost',
        label: 'Product Cost',
        type: 'number',
        width: 14,
        sumIf: APPROVED_ONLY,
      },
      // Delivery includes the call-center leg (same figure as the drawer).
      {
        key: 'deliveryFee',
        label: 'Delivery Fee',
        type: 'number',
        width: 14,
        sumIf: APPROVED_ONLY,
      },
      {
        key: 'rtoFee',
        label: 'RTO Fee',
        type: 'number',
        width: 12,
        sumIf: APPROVED_ONLY,
      },
      // One column per fee the platform can charge, then the total — see the
      // `wallet-txn` fetcher, which fills `fee:<key>` from order_fees.
      ...FEE_OPTIONS.map((o) => ({
        key: `fee:${o.key}`,
        label: o.label,
        type: 'number' as const,
        width: 16,
        sumIf: APPROVED_ONLY,
      })),
      {
        key: 'feeOther',
        label: 'Other fees',
        type: 'number',
        width: 14,
        sumIf: APPROVED_ONLY,
      },
      {
        key: 'feesTotal',
        label: 'Total Fees',
        type: 'number',
        width: 14,
        sumIf: APPROVED_ONLY,
      },
      {
        key: 'grossSrc',
        label: 'Due COD',
        type: 'number',
        width: 14,
        sumIf: APPROVED_ONLY,
      },
      {
        key: 'grossBase',
        label: 'Due COD (USD)',
        type: 'number',
        width: 17,
        sumIf: APPROVED_ONLY,
      },
      { key: 'currencyCode', label: 'Currency', width: 10 },
      { key: 'note', label: 'Note', width: 30 },
      { key: 'detailsText', label: 'Details', width: 34 },
      { key: 'decidedAt', label: 'Decided', type: 'date', width: 20 },
    ],
    // 046 / 052 — Finance → Wallets: one row per merchant with a non-zero
    // balance, in either direction.
    invoices: [
      { key: 'userId', label: 'Merchant ID', type: 'int', width: 12 },
      { key: 'userLabel', label: 'Merchant', width: 26 },
      { key: 'direction', label: 'Direction', width: 12 },
      { key: 'bankLabel', label: 'Bank account', width: 30 },
      { key: 'amountSrc', label: 'Balance', type: 'number', width: 16 },
      { key: 'currencyCode', label: 'Currency', width: 10 },
      {
        key: 'amountBase',
        label: 'Balance (USD)',
        type: 'number',
        width: 18,
      },
      {
        key: 'balanceBase',
        label: 'Signed balance (USD)',
        type: 'number',
        width: 20,
      },
      {
        key: 'hasOpenRequest',
        label: 'Pending request',
        type: 'bool',
        width: 16,
      },
      { key: 'lastUpdate', label: 'Last Update', type: 'date', width: 20 },
    ],
    // 046 — Finance → Bank Accounts.
    'bank-accounts': [
      { key: 'id', label: 'ID', type: 'int', width: 10 },
      { key: 'userId', label: 'Merchant ID', type: 'int', width: 12 },
      { key: 'userLabel', label: 'Merchant', width: 26 },
      { key: 'bankName', label: 'Bank', width: 24 },
      { key: 'firstDetail', label: 'Account detail', width: 34 },
      { key: 'allDetails', label: 'All details', width: 60 },
      { key: 'holderName', label: 'Holder', width: 22 },
      { key: 'countryName', label: 'Country', width: 18 },
      { key: 'isPrimary', label: 'Primary', type: 'bool', width: 10 },
      { key: 'createdAt', label: 'Added', type: 'date', width: 20 },
    ],
    // The catalog Services-tab leads. Wider than the screen: both the raw
    // booleans and the derived "services" label, the note, the public product
    // link, and who submitted it.
    'service-requests': [
      { key: 'id', label: 'ID', type: 'int', width: 9 },
      { key: 'name', label: 'Name', width: 22 },
      { key: 'phone', label: 'Phone', width: 18 },
      { key: 'email', label: 'Email', width: 28 },
      { key: 'services', label: 'Services', width: 16 },
      { key: 'wantsLogistics', label: 'Logistics', type: 'bool', width: 10 },
      { key: 'wantsCallcenter', label: 'Call centre', type: 'bool', width: 11 },
      { key: 'product', label: 'Product', width: 32 },
      { key: 'productUrl', label: 'Product link', width: 46 },
      { key: 'country', label: 'Country', width: 18 },
      { key: 'account', label: 'Submitted by', width: 22 },
      { key: 'status', label: 'Status', width: 12 },
      { key: 'note', label: 'Internal note', width: 40 },
      { key: 'source', label: 'Source', width: 14 },
      { key: 'locale', label: 'Locale', width: 8 },
      { key: 'createdAt', label: 'Received', type: 'date', width: 20 },
      { key: 'updatedAt', label: 'Updated', type: 'date', width: 20 },
    ],
  };

  /** The trader wallet export's second tab. */
  private static readonly TRADER_DELIVERED_SHEET: ExportSheet = {
    name: 'Delivered orders',
    columns: [
      { key: 'reference', label: 'Reference', width: 14 },
      { key: 'products', label: 'Products', width: 44 },
      { key: 'pieces', label: 'Pieces', type: 'int', width: 10 },
      { key: 'amount', label: 'Amount', width: 18 },
      { key: 'status', label: 'Status', width: 12 },
      { key: 'createdAt', label: 'Created', type: 'date', width: 20 },
      { key: 'updatedAt', label: 'Updated', type: 'date', width: 20 },
    ],
  };

  /** The "SKUs" worksheet of the Products export: one row per live SKU. */
  private static readonly PRODUCT_SKU_SHEET: ExportSheet = {
    name: 'SKUs',
    columns: [
      { key: 'productId', label: 'Product ID', type: 'int', width: 11 },
      { key: 'productTitle', label: 'Product title', width: 40 },
      { key: 'code', label: 'SKU', width: 28 },
      { key: 'countryName', label: 'Country', width: 18 },
      { key: 'supplyModel', label: 'Supply model', width: 16 },
      { key: 'stock', label: 'Stock', type: 'int', width: 10 },
      { key: 'price', label: 'Price', type: 'number', width: 12 },
      { key: 'currencyCode', label: 'Currency', width: 10 },
    ],
  };

  /**
   * Start an export of the list the user is looking at.
   *
   * `kind` selects BOTH the fetcher and the column set, and the permission
   * checked is the same one that guards the list — so nothing can be exported
   * that could not be read on screen. Export is not a second, weaker door.
   */
  @Mutation(() => ExportJobModel)
  async adminStartExport(
    @Args() full: AdminExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    const { kind, format, ...args } = full;
    // `exports.create` guards every admin list. The wallet sheet is also open to
    // `wallet.export` (a merchant exporting his OWN wallet — the fetcher below
    // pins the scope exactly like the grid). Either grant is enough there.
    const allowed =
      (await this.authz.hasAll(me.id, ['exports.create'])) ||
      (kind === 'wallet-txn' &&
        (await this.authz.hasAll(me.id, ['wallet.export'])));
    if (!allowed) throw AppException.forbidden();
    if (
      kind === 'shopify-products' ||
      kind === 'easyorder-products' ||
      kind === 'lightfunnels-products'
    ) {
      const platform = kind.replace('-products', '') as ExportPlatform;
      const day = new Date().toISOString().slice(0, 10);
      const fallback = platform === 'easyorder' ? 'xlsx' : 'csv';
      const asked = format ?? fallback;
      // 'url' hands back a shared link to the JSON export, not a file.
      const ext = asked === 'url' ? 'json' : asked;
      const filename = `${platform}-products-${day}.${ext}`;
      const encode = (products: ShopifyProduct[]): Promise<Buffer> =>
        platform === 'shopify'
          ? this.encodeShopify(ext, products)
          : this.encodePlatform(platform, ext, products);
      return this.startShopifyExport(args as AdminProductsArgs, me, {
        filename: asked === 'url' ? `${platform}-links-${day}.json` : filename,
        ext: asked === 'url' ? 'json' : ext,
        build:
          asked === 'url'
            ? async (products) => {
                const productLinks = await this.exports.publishLink(
                  await encode(products),
                  filename,
                  'json',
                );
                return Buffer.from(JSON.stringify({ productLinks }), 'utf8');
              }
            : encode,
      });
    }
    if (kind === 'shopify-inventory') {
      return this.startShopifyExport(args as AdminProductsArgs, me, {
        filename: `shopify-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
        ext: 'csv',
        build: (products) => Promise.resolve(toInventoryCsv(products)),
      });
    }
    const columns = AdminResolver.COLUMNS[kind];
    const fetcher = this.fetcherFor(kind, args, me);
    if (!columns || !fetcher) {
      throw new Error(`Unknown export kind: ${kind}`);
    }
    // The wallet sheet is named after the merchant whose wallet it holds: the
    // one staff opened, otherwise the caller himself (same rule as the rows).
    let fileBase: string | undefined;
    if (kind === 'wallet-txn') {
      const opened =
        args.userId &&
        /^\d+$/.test(args.userId) &&
        (await this.authz.hasAll(me.id, ['wallet.viewAll']));
      fileBase = `COD_#${opened ? args.userId : me.id}`;
    }
    return this.exports.start(
      {
        kind,
        fileBase,
        columns,
        extraSheet:
          kind === 'products'
            ? AdminResolver.PRODUCT_SKU_SHEET
            : kind === 'trader-wallet-txn'
              ? AdminResolver.TRADER_DELIVERED_SHEET
              : undefined,
        args,
        ownerId: me.id,
      },
      fetcher,
    );
  }

  /**
   * Export Center → Shopify. Same filters and same scoping as the Products
   * list; `out.build` turns the products into the file the job hands back.
   * No cache: a file is built fresh on each request.
   */
  private async startShopifyExport(
    args: AdminProductsArgs,
    me: AuthContextUser,
    out: {
      filename: string;
      ext: ExportExt;
      build: (
        products: ShopifyProduct[],
        progress: (done: number, total: number) => Promise<void>,
      ) => Promise<Buffer>;
    },
  ): Promise<ExportJobModel> {
    const agencyIds = await this.agencyProductScope(me);
    const merchantId = (await this.isMerchantCaller(me.id))
      ? me.id.toString()
      : (args.merchantId ?? undefined);
    return this.exports.startCustom(
      {
        ownerId: me.id,
        filename: out.filename,
        windowLabel: describeWindow(
          resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo),
        ),
        ext: out.ext,
      },
      async (progress) => {
        const products: ShopifyProduct[] = [];
        for (let page = 1; ; page++) {
          const query = Object.assign(new AdminProductsArgs(), args, {
            page,
            perPage: 500,
            merchantId,
            agencyMerchantIds: agencyIds ?? undefined,
          });
          const r = await this.catalog.products(query);
          products.push(
            ...(await this.catalog.shopifyProducts(
              r.rows.map((p) => Number(p.id)),
              merchantId,
              args,
            )),
          );
          const total = Math.min(r.pageInfo.total, 100_000);
          await progress(products.length, total);
          if (r.rows.length < 500 || products.length >= total) break;
        }
        return out.build(products, progress);
      },
    );
  }

  private encodePlatform(
    platform: Exclude<ExportPlatform, 'shopify'>,
    format: ShopifyFormat,
    products: ShopifyProduct[],
  ): Promise<Buffer> {
    // The PDF is for reading, not importing: one layout serves every platform.
    if (format === 'pdf') return this.encodeShopify(format, products);
    const [columns, rows] =
      platform === 'easyorder'
        ? [EASYORDER_COLUMNS, toEasyOrderRows(products)]
        : [LIGHTFUNNELS_COLUMNS, toLightFunnelsRows(products)];
    if (format === 'xlsx') return this.exports.encodePlain(columns, rows);
    if (format === 'csv') return Promise.resolve(rowsToCsv(columns, rows));
    if (format === 'json') return Promise.resolve(rowsToJson(rows));
    if (format === 'xls') return Promise.resolve(rowsToXls(columns, rows));
    return Promise.resolve(rowsToXml(columns, rows));
  }

  private encodeShopify(
    format: ShopifyFormat,
    products: ShopifyProduct[],
  ): Promise<Buffer> {
    if (format === 'xml') return Promise.resolve(toXml(products));
    const rows = toShopifyRows(products);
    if (format === 'csv') return Promise.resolve(toCsv(rows));
    if (format === 'json') return Promise.resolve(rowsToJson(rows));
    if (format === 'xls')
      return Promise.resolve(rowsToXls(SHOPIFY_COLUMNS, rows));
    if (format === 'xlsx')
      return this.exports.encodePlain(SHOPIFY_COLUMNS, rows);
    // PDF is for reading, not importing: only the columns that fit on a page.
    return this.pdf.render({
      title: 'Shopify products',
      meta: [`${products.length} products`],
      landscape: true,
      sections: [
        {
          heading: 'Products',
          columns: [
            { header: 'Title', width: '*' },
            { header: 'SKU', width: 140 },
            { header: 'Variant', width: 110 },
            { header: 'Country', width: 80 },
            { header: 'Price', align: 'right', width: 70 },
            { header: 'Qty', align: 'right', width: 40 },
            { header: 'Status', width: 40 },
          ],
          rows: products.flatMap((p) =>
            (p.variants.length ? p.variants : [undefined]).map((v) => [
              p.title,
              v?.sku,
              v && variantLabel(v),
              v?.country,
              v?.price ? `${v.price} ${v.currency}` : '',
              v?.stock,
              p.published ? 'active' : 'draft',
            ]),
          ),
        },
      ],
    });
  }

  // No grant here on purpose: whoever STARTED a job (staff via `exports.create`,
  // a merchant via `wallet.export`) must be able to poll it. A permission on
  // this query made a merchant's export start fine and then be refused on every
  // poll. Authorisation is the owner check inside `exports.get` — only the user
  // who started the job can read it.
  @Query(() => ExportJobModel)
  adminExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.get(id, me.id);
  }

  /**
   * Drains one list, page by page, flattening each row to sheet-friendly
   * scalars. Arrays become comma-joined strings here rather than in the
   * encoder — the encoder takes JSON and knows nothing about roles or flags,
   * which is exactly what keeps it a reusable service.
   */
  private fetcherFor(
    kind: string,
    base: AdminListArgs,
    me: AuthContextUser,
  ): ExportFetcher | undefined {
    const withPage = <T extends AdminListArgs>(a: T, p: number, n: number): T =>
      Object.assign(Object.create(Object.getPrototypeOf(a) as object) as T, a, {
        page: p,
        perPage: n,
      });

    switch (kind) {
      case 'users':
        return async (page, perPage) => {
          const r = await this.users.list(
            withPage(base as AdminUsersArgs, page, perPage),
            me.id,
          );
          // `email`/`phone` arrive already redacted from `users.list` when the
          // caller lacks `users.viewPii` — nothing to gate here. `avatar` is a
          // stored root-relative path; the exporter needs it absolute to fetch.
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((u) => ({
              ...u,
              roleNames: u.roles.map((x) => x.name).join(', '),
              avatar: absoluteMediaUrl(u.avatar),
            })),
          };
        };
      case 'products':
        return async (page, perPage) => {
          await this.assertActivityAccess(base as AdminProductsArgs, me.id);
          const agencyIds = await this.agencyProductScope(me);
          const r = await this.catalog.products({
            ...withPage(base as AdminProductsArgs, page, perPage),
            agencyMerchantIds: agencyIds ?? undefined,
          } as AdminProductsArgs);
          // A merchant exports only his own products/SKUs — the same pin the
          // list applies; never trusted from the client.
          const merchantId = (await this.isMerchantCaller(me.id))
            ? me.id.toString()
            : ((base as AdminProductsArgs).merchantId ?? undefined);
          // SKUs for this page — a bounded follow-up. The product row carries
          // the FIRST SKU (+ its stock/price); the rest go on the SKUs sheet.
          const skus = await this.catalog.skusForProducts(
            r.rows.map((p) => Number(p.id)),
            merchantId,
          );
          const extraRows = r.rows.flatMap((p) =>
            (skus.get(Number(p.id)) ?? []).map((s) => ({
              productId: p.id,
              productTitle: p.title,
              ...s,
            })),
          );
          return {
            total: r.pageInfo.total,
            extraRows,
            rows: r.rows.map((p) => {
              const first = skus.get(Number(p.id))?.[0];
              return {
                ...p,
                titleEn: p.title,
                // Country NAMES, not ISO codes — the same list the Markets column
                // shows on screen, spelled out.
                markets: p.markets.map((m) => m.name).join(', '),
                // First SKU only. The list's own Stock/Price are drop-shipping
                // rollups (0 for a Services product), so the sheet reads the SKU.
                skus: first?.code ?? '',
                availableUnits: first?.stock,
                fromPrice: first?.price,
                currencyCode: first?.currencyCode,
                productUrl: productPublicUrl(p.slug),
                supplyModel:
                  p.isDropshipping && p.isWholesale
                    ? 'Both'
                    : p.isDropshipping
                      ? 'Drop-shipping'
                      : p.isWholesale
                        ? 'Wholesale'
                        : '—',
                // The EXACT three-way label the table's Status column derives from
                // the same two fields: not admin-approved → Pending; approved and
                // listed → Live; approved but unlisted → Hidden.
                status:
                  p.status !== 'accepted_admin'
                    ? 'Pending'
                    : p.availability
                      ? 'Live'
                      : 'Hidden',
              };
            }),
          };
        };
      case 'service-requests':
        return async (page, perPage) => {
          const r = await this.catalog.serviceRequests(
            withPage(base as AdminServiceRequestsArgs, page, perPage),
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((s) => ({
              ...s,
              // "Full Operation" is the label for both-ticked; otherwise the
              // one service asked for. Mirrors the on-screen Services column.
              services:
                s.wantsLogistics && s.wantsCallcenter
                  ? 'Full Operation'
                  : s.wantsLogistics
                    ? 'Logistics'
                    : s.wantsCallcenter
                      ? 'Call centre'
                      : '—',
              product: s.productTitle ?? '—',
              productUrl: s.productSlug ? productPublicUrl(s.productSlug) : '',
              country: s.countryName ?? '—',
              account: s.userLabel ?? 'Guest',
            })),
          };
        };
      case 'countries':
        return async (page, perPage) => {
          const r = await this.catalog.countries(
            withPage(base as AdminCountriesArgs, page, perPage),
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((c) => ({
              ...c,
              image: absoluteMediaUrl(c.image),
            })),
          };
        };
      case 'lanes':
        return async (page, perPage) => {
          const r = await this.catalog.lanes(
            withPage(base as AdminLanesArgs, page, perPage),
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((l) => ({
              ...l,
              originCodes: l.origins.map((o) => o.code).join(', '),
            })),
          };
        };
      case 'roles':
        return async (page, perPage) => {
          const r = await this.access.roles(
            withPage(base as AdminRolesArgs, page, perPage),
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((x) => ({
              ...x,
              permissionGroups: x.permissionGroups.join(', '),
            })),
          };
        };
      case 'permissions':
        return async (page, perPage) => {
          const r = await this.access.permissions(
            withPage(base as AdminPermissionsArgs, page, perPage),
          );
          return { total: r.pageInfo.total, rows: r.rows };
        };
      case 'trader-wallet-txn':
        return async (page, perPage) => {
          if (!(await this.authz.hasAll(me.id, ['traders.wallet.view']))) {
            throw AppException.forbidden();
          }
          const eb = base as AdminExportArgs;
          if (eb.traderIds?.length !== 1) {
            throw AppException.validation('Open one trader wallet to export it.');
          }
          const wArgs = {
            ...eb,
            traderId: eb.traderIds[0],
            status: eb.txnStatus,
            kind: eb.txnKind,
          } as unknown as TraderWalletTxnListArgs;
          const r = await this.traderWallet.list(
            withPage(wArgs, page, perPage),
          );
          // The second sheet is read whole with the first chunk: the job stops
          // paging when the transactions run out. Ticked rows are transaction
          // ids, so they do not narrow the orders.
          const delivered =
            page === 1
              ? await this.traderWallet.deliveredForExport(
                  Object.assign({}, wArgs, { ids: undefined }),
                )
              : [];
          return {
            total: r.pageInfo.total,
            extraRows: delivered.map((d) => ({
              reference: `#${d.orderId}`,
              products: d.items.map((i) => `${i.sku} x${i.qty}`).join(', '),
              pieces: d.items.reduce((n, i) => n + i.qty, 0),
              amount: d.amounts
                .map((a) => `${a.amount} ${a.currencyCode}`)
                .join(' + '),
              status: d.paid ? 'Paid' : 'Unpaid',
              createdAt: d.createdAt.toISOString(),
              updatedAt: d.updatedAt.toISOString(),
            })),
            rows: r.rows.map((row) => ({
              ...row,
              detailsText: detailsText(row.details),
            })),
          };
        };
      case 'wallet-txn': {
        // Totals-row parity with the page footer: COD and Fees count ONCE per
        // order (on its first approved `order` row), exactly like
        // WalletService.totals. Later rows of the same order keep their other
        // columns but carry no COD / fees figure.
        const countedOrders = new Set<string>();
        // Read once, on the first page: a hold changed halfway through must not
        // leave the sheet with two answers.
        let closing: ReturnType<WalletService['exportClosing']> | undefined;
        return async (page, perPage) => {
          // Export is "the current view" — and for the wallet that view is the
          // caller's OWN transactions. Staff exporting a specific merchant's
          // wallet is a later refinement (the shared startExport mutation does
          // not forward `?userId=`).
          const canViewAll = await this.authz.hasAll(me.id, ['wallet.viewAll']);
          const eb = base as AdminExportArgs;
          // `txnStatus`/`txnKind` on the wire → `status`/`kind` on the real
          // args class — renamed only because `kind` and `status` were
          // already spoken for on the shared export args (see AdminExportArgs).
          const wArgs = {
            ...eb,
            status: eb.txnStatus,
            kind: eb.txnKind,
          } as unknown as WalletTxnListArgs;
          const r = await this.wallet.list(
            { id: me.id, canViewAll },
            withPage(wArgs, page, perPage),
          );
          // Month = "October 2026", derived per row so a sheet can be filtered
          // by month directly. UTC, the same clock the Date cell is written in.
          const monthOf = (d: unknown): string | null => {
            const t = d instanceof Date ? d : new Date(String(d));
            return Number.isNaN(t.getTime())
              ? null
              : t.toLocaleString('en-US', {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                });
          };
          const [{ fees: byRow, orders: byOrder }, products] =
            await Promise.all([
              this.wallet.feesByRow(r.rows),
              this.wallet.productsByOrder(r.rows),
            ]);
          const known = new Set(FEE_OPTIONS.map((o) => o.key));
          closing ??= this.wallet.exportClosing(
            { id: me.id, canViewAll },
            wArgs,
          );
          const { hold, reset } = (await closing) ?? {};
          const chunk: ExportChunk = {
            total: r.pageInfo.total,
            consumed: r.rows.length,
            rows: r.rows.map((row) => {
              const fees =
                row.orderId != null && row.epoch != null
                  ? byRow.get(`${row.orderId}:${row.epoch}`)
                  : undefined;
              const extra: Record<string, string | null> = {
                product:
                  row.orderId != null
                    ? (products.get(row.orderId) ?? null)
                    : null,
                detailsText: detailsText(row.details),
              };
              // Order-level money (not in order_fees): only on the order's own
              // rows, and a zero is left blank so an unused column can vanish.
              const ord =
                row.kind === 'order' && row.orderId != null
                  ? byOrder.get(row.orderId)
                  : undefined;
              const nz = (d?: Prisma.Decimal): string | null =>
                d && !d.isZero() ? d.toFixed(2) : null;
              let total = (ord?.delivery ?? new Prisma.Decimal(0)).add(
                ord?.rto ?? 0,
              );
              extra.productCost = nz(ord?.cost);
              extra.deliveryFee = nz(ord?.delivery);
              extra.rtoFee = nz(ord?.rto);
              // Our lift share on old 50/50-split orders is a fee too, so Total Fees
              // = delivery + RTO + every fee column + Other + Product Cost.
              let other = ord?.company ?? new Prisma.Decimal(0);
              for (const [key, amt] of fees ?? []) {
                total = total.add(amt);
                if (known.has(key)) extra[`fee:${key}`] = amt.toFixed(2);
                else other = other.add(amt);
              }
              let codAmount = row.codAmount;
              // Same figure the page footer sums: orders.fees_total.
              let feesTotal = row.feesTotal;
              if (row.status === 'approved') {
                const first =
                  row.kind === 'order' &&
                  row.orderId != null &&
                  !countedOrders.has(row.orderId);
                if (first) countedOrders.add(row.orderId as string);
                else {
                  codAmount = null;
                  feesTotal = null;
                  // Order-level parts belong to the order's FIRST row only, so a
                  // column sum still equals the Total Fees sum.
                  extra.productCost = null;
                  extra.deliveryFee = null;
                  extra.rtoFee = null;
                  other = other.sub(ord?.company ?? new Prisma.Decimal(0));
                }
                // Same rule as the footer: COD sums delivered + paid orders only.
                if (!row.codCounts) codAmount = null;
              }
              return {
                ...row,
                ...extra,
                feeOther: other.isZero() ? null : other.toFixed(2),
                codAmount,
                feesTotal,
                month: monthOf(row.createdAt),
                ...(reset?.id === row.id && {
                  grossSrc: reset.grossSrc ?? row.grossSrc,
                  grossBase: reset.grossBase,
                }),
              };
            }),
          };
          // The sheet's last line, so its "Total" row lands on the Available
          // Balance the wallet page shows. `approved` = counted by that row.
          if (hold && r.pageInfo.page >= r.pageInfo.totalPages) {
            chunk.rows.push({
              createdAt: hold.setAt,
              month: monthOf(hold.setAt),
              kind: 'hold',
              label: 'Hold',
              status: 'approved',
              grossSrc: hold.grossSrc,
              grossBase: hold.grossBase,
              currencyCode: hold.currencyCode,
            });
          }
          return chunk;
        };
      }
      case 'invoices':
        return async (page, perPage) => {
          // `exports.create` guards the mutation; this is the per-kind gate the
          // `wallet-txn` fetcher applies too — the sheet is never a wider door.
          if (!(await this.authz.hasAll(me.id, ['wallet.invoices.view']))) {
            throw AppException.forbidden();
          }
          const r = await this.invoices.merchantInvoices(
            withPage(base, page, perPage),
            me.id,
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((row) => ({
              ...row,
              hasOpenRequest: row.openRequest != null,
              lastUpdate: row.openRequest?.createdAt ?? null,
            })),
          };
        };
      case 'bank-accounts':
        return async (page, perPage) => {
          if (
            !(await this.authz.hasAll(me.id, ['wallet.bankAccounts.manage']))
          ) {
            throw AppException.forbidden();
          }
          const r = await this.invoices.bankAccounts(
            withPage(base as BankAccountListArgs, page, perPage),
            { id: me.id, canManageAll: true },
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((row) => {
              const lines = row.fields.map((x) => `${x.key}: ${x.value}`);
              return {
                ...row,
                firstDetail: lines[0] ?? null,
                allDetails: lines.join(' | '),
              };
            }),
          };
        };
      default:
        return undefined;
    }
  }
}
