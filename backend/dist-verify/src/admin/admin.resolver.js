"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var AdminResolver_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminResolver = void 0;
const merchant_scope_1 = require("../scope/merchant-scope");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const fee_options_1 = require("../finance/fee-options");
const generated_1 = require("../prisma/catalog/generated");
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const admin_args_1 = require("./admin.args");
const admin_models_1 = require("./admin.models");
const admin_rate_sync_service_1 = require("./admin.rate-sync.service");
const admin_users_service_1 = require("./admin.users.service");
const admin_merchant_stats_1 = require("./admin.merchant-stats");
const fee_waiver_service_1 = require("../orders/fee-waiver.service");
const fee_waiver_model_1 = require("./fee-waiver.model");
const admin_catalog_service_1 = require("./admin.catalog.service");
const admin_access_service_1 = require("./admin.access.service");
const admin_mutations_service_1 = require("./admin.mutations.service");
const admin_crud_service_1 = require("./admin.crud.service");
const admin_content_service_1 = require("./admin.content.service");
const admin_product_service_1 = require("./admin.product.service");
const admin_activity_service_1 = require("./admin.activity.service");
const product_status_service_1 = require("../catalog/product-status.service");
const soft_delete_service_1 = require("../soft-delete/soft-delete.service");
const authz_service_1 = require("../authz/authz.service");
const wallet_service_1 = require("../wallet/wallet.service");
const invoices_service_1 = require("../invoices/invoices.service");
const cascade_plan_1 = require("../soft-delete/cascade-plan");
const app_exception_1 = require("../common/errors/app.exception");
function contentId(id, entity) {
    if (!/^\d+$/.test(id)) {
        throw app_exception_1.AppException.notFound(`That ${entity} does not exist.`);
    }
    return Number(id);
}
const admin_export_service_1 = require("./admin.export.service");
const public_urls_1 = require("../common/public-urls");
const pdf_document_service_1 = require("../export/pdf-document.service");
const admin_util_1 = require("./admin.util");
const shopify_export_1 = require("./shopify-export");
const platform_export_1 = require("./platform-export");
const APPROVED_ONLY = { key: 'status', value: 'approved' };
let AdminResolver = class AdminResolver {
    static { AdminResolver_1 = this; }
    users;
    merchantStats;
    catalog;
    access;
    exports;
    writes;
    crud;
    content;
    products;
    status;
    archive;
    activity;
    authz;
    wallet;
    invoices;
    rateSync;
    feeWaiver;
    scope;
    pdf;
    constructor(users, merchantStats, catalog, access, exports, writes, crud, content, products, status, archive, activity, authz, wallet, invoices, rateSync, feeWaiver, scope, pdf) {
        this.users = users;
        this.merchantStats = merchantStats;
        this.catalog = catalog;
        this.access = access;
        this.exports = exports;
        this.writes = writes;
        this.crud = crud;
        this.content = content;
        this.products = products;
        this.status = status;
        this.archive = archive;
        this.activity = activity;
        this.authz = authz;
        this.wallet = wallet;
        this.invoices = invoices;
        this.rateSync = rateSync;
        this.feeWaiver = feeWaiver;
        this.scope = scope;
        this.pdf = pdf;
    }
    async agencyProductScope(me) {
        const held = await this.authz.getEffectivePermissions(me.id);
        if (!held.has('products.viewAgency'))
            return null;
        const sc = await this.scope.resolve(me.id, {
            all: 'products.viewAll',
            agency: 'products.viewAgency',
            self: 'products.view',
        }, held);
        return sc.kind === 'agency' ? sc.ids.map(String).sort() : null;
    }
    entityKey(v) {
        if (!(0, cascade_plan_1.isEntityKey)(v)) {
            throw app_exception_1.AppException.validation(`Unknown section "${v}".`);
        }
        return v;
    }
    static MANAGE_GRANT = {
        order: 'orders.delete',
        country: 'countries.delete',
        city: 'cities.delete',
        area: 'areas.delete',
        lane: 'shippingLanes.manage',
        category: 'categories.manage',
        collection: 'collections.manage',
        banner: 'banners.manage',
        product: 'products.delete',
        offer: 'products.delete',
        sku: 'products.delete',
        serviceRequest: 'service-requests.manage',
        integration: 'integrations.manage',
        landingPage: 'landing-pages.delete',
        role: 'roles.manage',
        permission: 'permissions.manage',
        user: 'users.manage',
    };
    async requireManage(me, entity) {
        const needed = AdminResolver_1.MANAGE_GRANT[entity];
        if (!(await this.authz.hasAll(me.id, [needed]))) {
            throw app_exception_1.AppException.forbidden(`Archiving a ${cascade_plan_1.CASCADE_PLANS[entity].label.toLowerCase()} requires ${needed}.`);
        }
    }
    adminUsers(args, me) {
        return this.users.list(args, me.id);
    }
    adminMerchantStats(ids) {
        if (ids.length > 200 || !ids.every((i) => /^\d{1,18}$/.test(i))) {
            throw app_exception_1.AppException.validation('Invalid merchant ids.');
        }
        return this.merchantStats.stats(ids);
    }
    adminUser(id, me) {
        if (!/^\d+$/.test(id)) {
            throw app_exception_1.AppException.notFound('That user does not exist.');
        }
        return this.users.one(BigInt(id), me.id);
    }
    adminUserPermissionOverrides(userId) {
        if (!/^\d+$/.test(userId)) {
            throw app_exception_1.AppException.notFound('That user does not exist.');
        }
        return this.users.permissionOverrides(BigInt(userId));
    }
    adminUserFeeWaiver(userId) {
        if (!/^\d+$/.test(userId)) {
            throw app_exception_1.AppException.notFound('That user does not exist.');
        }
        return this.feeWaiver.get(BigInt(userId));
    }
    adminSetUserFeeWaiver(userId, enabled, limit, me) {
        if (!/^\d+$/.test(userId)) {
            throw app_exception_1.AppException.notFound('That user does not exist.');
        }
        return this.feeWaiver.set(BigInt(userId), enabled, limit, me.id);
    }
    async adminProducts(args, me) {
        args.agencyMerchantIds = (await this.agencyProductScope(me)) ?? undefined;
        if (args.agencyMerchantIds) {
            args.savedByMerchantId = undefined;
        }
        else if (await this.isMerchantCaller(me.id)) {
            args.merchantId = me.id.toString();
            args.savedByMerchantId = me.id.toString();
        }
        else {
            args.savedByMerchantId = undefined;
        }
        const page = await this.catalog.products(args);
        const labels = await this.products.creatorLabels(page.rows.map((r) => r.createdById), me.id);
        return {
            ...page,
            rows: page.rows.map((r) => ({
                ...r,
                createdByLabel: r.createdById ? labels.get(r.createdById) : undefined,
            })),
        };
    }
    async adminProductPrivateLink(productId, me) {
        const merchant = (await this.isMerchantCaller(me.id)) ? me.id : null;
        return this.catalog.privateLinkPath(productId, merchant);
    }
    async isMerchantCaller(userId) {
        const perms = await this.authz.getEffectivePermissions(userId);
        return perms.has('products.request') && !perms.has('products.manage');
    }
    adminServiceRequests(args) {
        return this.catalog.serviceRequests(args);
    }
    adminCountries(args) {
        return this.catalog.countries(args);
    }
    adminCities(args) {
        return this.catalog.cities(args);
    }
    adminAreas(args) {
        return this.catalog.areas(args);
    }
    adminCountry(id) {
        return this.catalog.country(id);
    }
    adminShippingLanes(args) {
        return this.catalog.lanes(args);
    }
    adminTraders(args) {
        return this.catalog.traders(args);
    }
    adminSaveTrader(input) {
        return this.writes.saveTrader(input);
    }
    adminLanesInto(countryId) {
        return this.catalog.lanesInto(countryId);
    }
    adminRoles(args) {
        return this.access.roles(args);
    }
    adminRole(id) {
        if (!/^\d+$/.test(id)) {
            throw app_exception_1.AppException.notFound('That role does not exist.');
        }
        return this.access.role(BigInt(id));
    }
    adminPermissions(args) {
        return this.access.permissions(args);
    }
    adminCategories(args) {
        return this.content.categories(args);
    }
    adminCollections(args) {
        return this.content.collections(args);
    }
    adminBanners(args) {
        return this.content.banners(args);
    }
    adminCategory(id) {
        return this.content.category(contentId(id, 'category'));
    }
    adminCollection(id) {
        return this.content.collection(contentId(id, 'collection'));
    }
    adminBanner(id) {
        return this.content.banner(contentId(id, 'banner'));
    }
    adminRoleOptions() {
        return this.access.roleOptions();
    }
    adminAccountManagerOptions() {
        return this.users.accountManagerOptions();
    }
    adminPermissionGroups() {
        return this.access.permissionGroups();
    }
    async adminUpdateCountryCurrency(input, me) {
        await this.writes.updateCountryCurrency({ ...input, actorId: me.id });
        return true;
    }
    adminSyncExchangeRates(me) {
        return this.rateSync.run('sync', me.id);
    }
    adminExchangeRateHistory(countryId, limit) {
        return this.rateSync.history(countryId, limit);
    }
    async adminUpdateCountryFees(input, me) {
        await this.writes.updateCountryFees({ ...input, actorId: me.id });
        return true;
    }
    adminUpsertLane(input) {
        return this.writes.upsertLane(input);
    }
    async adminUpdateServiceRequest(input) {
        await this.writes.updateServiceRequest(input);
        return true;
    }
    async adminDeleteLane(id) {
        await this.writes.deleteLane(id);
        return true;
    }
    async adminDeleteRole(id, me) {
        await this.writes.deleteRole(BigInt(id), me.id);
        return true;
    }
    async adminDeletePermission(id, me) {
        await this.writes.deletePermission(BigInt(id), me.id);
        return true;
    }
    async adminSetUserRoles(input, me) {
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
    adminCreateCountry(input, me) {
        if (input.id)
            throw new Error('Use adminEditCountry for an existing row');
        return this.crud.saveCountry(input, me.id);
    }
    adminEditCountry(input, me) {
        if (!input.id)
            throw new Error('Use adminCreateCountry for a new row');
        return this.crud.saveCountry(input, me.id);
    }
    adminCreateCity(input, me) {
        if (input.id)
            throw new Error('Use adminEditCity for an existing row');
        return this.crud.saveCity(input, me.id);
    }
    adminEditCity(input, me) {
        if (!input.id)
            throw new Error('Use adminCreateCity for a new row');
        return this.crud.saveCity(input, me.id);
    }
    adminCreateArea(input, me) {
        if (input.id)
            throw new Error('Use adminEditArea for an existing row');
        return this.crud.saveArea(input, me.id);
    }
    adminEditArea(input, me) {
        if (!input.id)
            throw new Error('Use adminCreateArea for a new row');
        return this.crud.saveArea(input, me.id);
    }
    adminSaveCategory(input, me) {
        return this.crud.saveCategory(input, me.id);
    }
    adminSaveCollection(input, me) {
        return this.crud.saveCollection(input, me.id);
    }
    adminSaveBanner(input, me) {
        return this.crud.saveBanner(input, me.id);
    }
    adminSaveLane(input, me) {
        return this.crud.saveLane(input, me.id);
    }
    adminSaveRole(input, me) {
        return this.crud.saveRole(input, me.id);
    }
    adminSavePermission(input, me) {
        return this.crud.savePermission(input, me.id);
    }
    adminSaveUser(input, me) {
        return this.crud.saveUser(input, me.id);
    }
    async adminSetUserPassword(input, me) {
        await this.crud.setUserPassword(input.userId, input.newPassword, me.id);
        return true;
    }
    adminSetUserPermissionOverrides(userId, permissionIds, me) {
        return this.crud.setUserPermissionOverrides(userId, permissionIds, me.id);
    }
    adminAssignAccountManager(input, me) {
        return this.crud.assignAccountManager(me.id, input.userIds.map((s) => BigInt(s)), input.managerId ? BigInt(input.managerId) : null);
    }
    adminSetUserActive(userId, active, me) {
        return this.crud.setUserActive(userId, active, me.id);
    }
    adminMintAccessLink(userId, me) {
        return this.crud.mintAccessLink(userId, me.id);
    }
    adminProductForm(me, productId) {
        return this.products.form(productId ?? undefined, me.id);
    }
    adminProductMerchants(me, search, limit) {
        return this.products.searchMerchants(search, limit, me.id);
    }
    async adminSaveProduct(input, me) {
        const perms = await this.authz.getEffectivePermissions(me.id);
        const canManage = perms.has('products.manage');
        const isMerchant = !canManage && perms.has('products.request');
        if (!canManage && !isMerchant)
            throw app_exception_1.AppException.forbidden();
        let ownerId = me.id;
        if (isMerchant &&
            input.merchantId &&
            input.merchantId !== me.id.toString()) {
            const sc = await this.scope.resolve(me.id, {
                all: 'products.viewAll',
                agency: 'products.viewAgency',
                self: 'products.view',
            });
            if (sc.kind !== 'agency')
                throw app_exception_1.AppException.forbidden();
            const target = BigInt(input.merchantId);
            (0, merchant_scope_1.assertMember)(sc, target, 'Merchant');
            ownerId = target;
        }
        return this.products.save(input, me.id, isMerchant, ownerId);
    }
    adminProductHeader(productId) {
        return this.products.header(productId);
    }
    adminSaveProductContent(input, me) {
        return this.products.saveContent(input, me.id);
    }
    async adminSaveProductMarkets(input, me) {
        const [canPrice, canStock] = await Promise.all([
            this.authz.hasAll(me.id, ['products.pricing']),
            this.authz.hasAll(me.id, ['products.stock']),
        ]);
        return this.products.saveMarkets(input, me.id, canPrice, canStock);
    }
    async adminProductStock(productId, me) {
        return this.products.stockList(productId, me.id, (await this.isMerchantCaller(me.id)) ? me.id : null);
    }
    async adminSkuStock(me, productId, skuId, limit) {
        return this.products.skuStock(productId, skuId, limit, me.id, (await this.isMerchantCaller(me.id)) ? me.id : null);
    }
    async adminProductStockMovements(me, productId, limit) {
        return this.products.productMovements(productId, limit, me.id, (await this.isMerchantCaller(me.id)) ? me.id : null);
    }
    adminAdjustSkuStock(productId, input, me) {
        return this.products.adjustStock(productId, input, me.id, { manual: true });
    }
    adminProductStatus(productId, me) {
        return this.status.transitionsFor(productId, me.id);
    }
    adminTransitionProduct(input, me) {
        return this.status.transition(input.productId, input.to, me.id, input.note);
    }
    adminPublishProduct(productId, me) {
        return this.status.publishDirect(productId, me.id);
    }
    adminSetProductAvailability(productId, available, me) {
        return this.status.setAvailability(productId, available, me.id);
    }
    adminArchivePreview(input, me) {
        return this.archive.preview(this.entityKey(input.entity), input.id);
    }
    async adminArchive(input, me) {
        const entity = this.entityKey(input.entity);
        await this.requireManage(me, entity);
        const res = await this.archive.archive(entity, input.id, me.id);
        return { batchId: res.batchId, total: res.total, drift: [] };
    }
    async adminArchiveMany(input, me) {
        const entity = this.entityKey(input.entity);
        await this.requireManage(me, entity);
        const res = await this.archive.archiveMany(entity, input.ids, me.id);
        return { batchId: res.batchIds[0] ?? '', total: res.total, drift: [] };
    }
    async adminRestore(batchId, me) {
        const res = await this.archive.restore(batchId, me.id);
        return { batchId: res.batchId, total: res.total, drift: res.drift };
    }
    adminRestoreMany(batchIds, me) {
        return this.archive.restoreMany(batchIds, me.id);
    }
    adminPurgePreview(batchId) {
        return this.archive.purgePreview(batchId);
    }
    async adminPurge(batchId, me) {
        const res = await this.archive.purge(batchId, me.id);
        return { batchId: res.batchId, total: res.total, drift: [] };
    }
    adminPurgeMany(batchIds, me) {
        return this.archive.purgeMany(batchIds, me.id);
    }
    async adminArchiveList(args, me) {
        return this.archive.listBatches(args, await this.authz.hasAll(me.id, ['users.viewPii']));
    }
    adminActivityLog(args, me) {
        return this.activity.list(args, me.id);
    }
    adminActivityActors(me, search) {
        return this.activity.actorOptions(search ?? null, me.id);
    }
    static COLUMNS = {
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
            ...fee_options_1.FEE_OPTIONS.map((o) => ({
                key: `fee:${o.key}`,
                label: o.label,
                type: 'number',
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
            { key: 'decidedAt', label: 'Decided', type: 'date', width: 20 },
        ],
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
    static PRODUCT_SKU_SHEET = {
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
    async adminStartExport(full, me) {
        const { kind, format, ...args } = full;
        const allowed = (await this.authz.hasAll(me.id, ['exports.create'])) ||
            (kind === 'wallet-txn' &&
                (await this.authz.hasAll(me.id, ['wallet.export'])));
        if (!allowed)
            throw app_exception_1.AppException.forbidden();
        if (kind === 'shopify-products' ||
            kind === 'easyorder-products' ||
            kind === 'lightfunnels-products') {
            const platform = kind.replace('-products', '');
            const day = new Date().toISOString().slice(0, 10);
            const fallback = platform === 'easyorder' ? 'xlsx' : 'csv';
            const asked = format ?? fallback;
            const ext = asked === 'url' ? 'json' : asked;
            const filename = `${platform}-products-${day}.${ext}`;
            const encode = (products) => platform === 'shopify'
                ? this.encodeShopify(ext, products)
                : this.encodePlatform(platform, ext, products);
            return this.startShopifyExport(args, me, {
                filename: asked === 'url' ? `${platform}-links-${day}.json` : filename,
                ext: asked === 'url' ? 'json' : ext,
                build: asked === 'url'
                    ? async (products) => {
                        const productLinks = await this.exports.publishLink(await encode(products), filename, 'json');
                        return Buffer.from(JSON.stringify({ productLinks }), 'utf8');
                    }
                    : encode,
            });
        }
        if (kind === 'shopify-inventory') {
            return this.startShopifyExport(args, me, {
                filename: `shopify-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
                ext: 'csv',
                build: (products) => Promise.resolve((0, shopify_export_1.toInventoryCsv)(products)),
            });
        }
        const columns = AdminResolver_1.COLUMNS[kind];
        const fetcher = this.fetcherFor(kind, args, me);
        if (!columns || !fetcher) {
            throw new Error(`Unknown export kind: ${kind}`);
        }
        return this.exports.start({
            kind,
            columns,
            extraSheet: kind === 'products' ? AdminResolver_1.PRODUCT_SKU_SHEET : undefined,
            args,
            ownerId: me.id,
        }, fetcher);
    }
    async startShopifyExport(args, me, out) {
        const agencyIds = await this.agencyProductScope(me);
        const merchantId = (await this.isMerchantCaller(me.id))
            ? me.id.toString()
            : (args.merchantId ?? undefined);
        return this.exports.startCustom({
            ownerId: me.id,
            filename: out.filename,
            windowLabel: (0, admin_util_1.describeWindow)((0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo)),
            ext: out.ext,
        }, async (progress) => {
            const products = [];
            for (let page = 1;; page++) {
                const query = Object.assign(new admin_args_1.AdminProductsArgs(), args, {
                    page,
                    perPage: 500,
                    merchantId,
                    agencyMerchantIds: agencyIds ?? undefined,
                });
                const r = await this.catalog.products(query);
                products.push(...(await this.catalog.shopifyProducts(r.rows.map((p) => Number(p.id)), merchantId)));
                const total = Math.min(r.pageInfo.total, 100_000);
                await progress(products.length, total);
                if (r.rows.length < 500 || products.length >= total)
                    break;
            }
            return out.build(products, progress);
        });
    }
    encodePlatform(platform, format, products) {
        if (format === 'pdf')
            return this.encodeShopify(format, products);
        const [columns, rows] = platform === 'easyorder'
            ? [platform_export_1.EASYORDER_COLUMNS, (0, platform_export_1.toEasyOrderRows)(products)]
            : [platform_export_1.LIGHTFUNNELS_COLUMNS, (0, platform_export_1.toLightFunnelsRows)(products)];
        if (format === 'xlsx')
            return this.exports.encodePlain(columns, rows);
        if (format === 'csv')
            return Promise.resolve((0, platform_export_1.rowsToCsv)(columns, rows));
        if (format === 'json')
            return Promise.resolve((0, platform_export_1.rowsToJson)(rows));
        if (format === 'xls')
            return Promise.resolve((0, platform_export_1.rowsToXls)(columns, rows));
        return Promise.resolve((0, platform_export_1.rowsToXml)(columns, rows));
    }
    encodeShopify(format, products) {
        if (format === 'xml')
            return Promise.resolve((0, shopify_export_1.toXml)(products));
        const rows = (0, shopify_export_1.toShopifyRows)(products);
        if (format === 'csv')
            return Promise.resolve((0, shopify_export_1.toCsv)(rows));
        if (format === 'json')
            return Promise.resolve((0, platform_export_1.rowsToJson)(rows));
        if (format === 'xls')
            return Promise.resolve((0, platform_export_1.rowsToXls)(shopify_export_1.SHOPIFY_COLUMNS, rows));
        if (format === 'xlsx')
            return this.exports.encodePlain(shopify_export_1.SHOPIFY_COLUMNS, rows);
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
                    rows: products.flatMap((p) => (p.variants.length ? p.variants : [undefined]).map((v) => [
                        p.title,
                        v?.sku,
                        v && (0, shopify_export_1.variantLabel)(v),
                        v?.country,
                        v?.price ? `${v.price} ${v.currency}` : '',
                        v?.stock,
                        p.published ? 'active' : 'draft',
                    ])),
                },
            ],
        });
    }
    adminExportJob(id, me) {
        return this.exports.get(id, me.id);
    }
    fetcherFor(kind, base, me) {
        const withPage = (a, p, n) => Object.assign(Object.create(Object.getPrototypeOf(a)), a, {
            page: p,
            perPage: n,
        });
        switch (kind) {
            case 'users':
                return async (page, perPage) => {
                    const r = await this.users.list(withPage(base, page, perPage), me.id);
                    return {
                        total: r.pageInfo.total,
                        rows: r.rows.map((u) => ({
                            ...u,
                            roleNames: u.roles.map((x) => x.name).join(', '),
                            avatar: (0, public_urls_1.absoluteMediaUrl)(u.avatar),
                        })),
                    };
                };
            case 'products':
                return async (page, perPage) => {
                    const agencyIds = await this.agencyProductScope(me);
                    const r = await this.catalog.products({
                        ...withPage(base, page, perPage),
                        agencyMerchantIds: agencyIds ?? undefined,
                    });
                    const merchantId = (await this.isMerchantCaller(me.id))
                        ? me.id.toString()
                        : (base.merchantId ?? undefined);
                    const skus = await this.catalog.skusForProducts(r.rows.map((p) => Number(p.id)), merchantId);
                    const extraRows = r.rows.flatMap((p) => (skus.get(Number(p.id)) ?? []).map((s) => ({
                        productId: p.id,
                        productTitle: p.title,
                        ...s,
                    })));
                    return {
                        total: r.pageInfo.total,
                        extraRows,
                        rows: r.rows.map((p) => {
                            const first = skus.get(Number(p.id))?.[0];
                            return {
                                ...p,
                                titleEn: p.title,
                                markets: p.markets.map((m) => m.name).join(', '),
                                skus: first?.code ?? '',
                                availableUnits: first?.stock,
                                fromPrice: first?.price,
                                currencyCode: first?.currencyCode,
                                productUrl: (0, public_urls_1.productPublicUrl)(p.slug),
                                supplyModel: p.isDropshipping && p.isWholesale
                                    ? 'Both'
                                    : p.isDropshipping
                                        ? 'Drop-shipping'
                                        : p.isWholesale
                                            ? 'Wholesale'
                                            : '—',
                                status: p.status !== 'accepted_admin'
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
                    const r = await this.catalog.serviceRequests(withPage(base, page, perPage));
                    return {
                        total: r.pageInfo.total,
                        rows: r.rows.map((s) => ({
                            ...s,
                            services: s.wantsLogistics && s.wantsCallcenter
                                ? 'Full Operation'
                                : s.wantsLogistics
                                    ? 'Logistics'
                                    : s.wantsCallcenter
                                        ? 'Call centre'
                                        : '—',
                            product: s.productTitle ?? '—',
                            productUrl: s.productSlug ? (0, public_urls_1.productPublicUrl)(s.productSlug) : '',
                            country: s.countryName ?? '—',
                            account: s.userLabel ?? 'Guest',
                        })),
                    };
                };
            case 'countries':
                return async (page, perPage) => {
                    const r = await this.catalog.countries(withPage(base, page, perPage));
                    return {
                        total: r.pageInfo.total,
                        rows: r.rows.map((c) => ({
                            ...c,
                            image: (0, public_urls_1.absoluteMediaUrl)(c.image),
                        })),
                    };
                };
            case 'lanes':
                return async (page, perPage) => {
                    const r = await this.catalog.lanes(withPage(base, page, perPage));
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
                    const r = await this.access.roles(withPage(base, page, perPage));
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
                    const r = await this.access.permissions(withPage(base, page, perPage));
                    return { total: r.pageInfo.total, rows: r.rows };
                };
            case 'wallet-txn': {
                const countedOrders = new Set();
                return async (page, perPage) => {
                    const canViewAll = await this.authz.hasAll(me.id, ['wallet.viewAll']);
                    const eb = base;
                    const wArgs = {
                        ...eb,
                        status: eb.txnStatus,
                        kind: eb.txnKind,
                    };
                    const r = await this.wallet.list({ id: me.id, canViewAll }, withPage(wArgs, page, perPage));
                    const monthOf = (d) => {
                        const t = d instanceof Date ? d : new Date(String(d));
                        return Number.isNaN(t.getTime())
                            ? null
                            : t.toLocaleString('en-US', {
                                month: 'long',
                                year: 'numeric',
                                timeZone: 'UTC',
                            });
                    };
                    const { fees: byRow, orders: byOrder } = await this.wallet.feesByRow(r.rows);
                    const known = new Set(fee_options_1.FEE_OPTIONS.map((o) => o.key));
                    return {
                        total: r.pageInfo.total,
                        rows: r.rows.map((row) => {
                            const fees = row.orderId != null && row.epoch != null
                                ? byRow.get(`${row.orderId}:${row.epoch}`)
                                : undefined;
                            const extra = {};
                            const ord = row.kind === 'order' && row.orderId != null
                                ? byOrder.get(row.orderId)
                                : undefined;
                            const nz = (d) => d && !d.isZero() ? d.toFixed(2) : null;
                            let total = (ord?.delivery ?? new generated_1.Prisma.Decimal(0)).add(ord?.rto ?? 0);
                            extra.productCost = nz(ord?.cost);
                            extra.deliveryFee = nz(ord?.delivery);
                            extra.rtoFee = nz(ord?.rto);
                            let other = ord?.company ?? new generated_1.Prisma.Decimal(0);
                            for (const [key, amt] of fees ?? []) {
                                total = total.add(amt);
                                if (known.has(key))
                                    extra[`fee:${key}`] = amt.toFixed(2);
                                else
                                    other = other.add(amt);
                            }
                            let codAmount = row.codAmount;
                            let feesTotal = row.feesTotal;
                            if (row.status === 'approved') {
                                const first = row.kind === 'order' &&
                                    row.orderId != null &&
                                    !countedOrders.has(row.orderId);
                                if (first)
                                    countedOrders.add(row.orderId);
                                else {
                                    codAmount = null;
                                    feesTotal = null;
                                    extra.productCost = null;
                                    extra.deliveryFee = null;
                                    extra.rtoFee = null;
                                    other = other.sub(ord?.company ?? new generated_1.Prisma.Decimal(0));
                                }
                                if (!row.codCounts)
                                    codAmount = null;
                            }
                            return {
                                ...row,
                                ...extra,
                                feeOther: other.isZero() ? null : other.toFixed(2),
                                codAmount,
                                feesTotal,
                                month: monthOf(row.createdAt),
                            };
                        }),
                    };
                };
            }
            case 'invoices':
                return async (page, perPage) => {
                    if (!(await this.authz.hasAll(me.id, ['wallet.invoices.view']))) {
                        throw app_exception_1.AppException.forbidden();
                    }
                    const r = await this.invoices.merchantInvoices(withPage(base, page, perPage), me.id);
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
                    if (!(await this.authz.hasAll(me.id, ['wallet.bankAccounts.manage']))) {
                        throw app_exception_1.AppException.forbidden();
                    }
                    const r = await this.invoices.bankAccounts(withPage(base, page, perPage), { id: me.id, canManageAll: true });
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
};
exports.AdminResolver = AdminResolver;
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminUserPageModel),
    (0, permissions_decorator_1.Permissions)('users.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminUsersArgs, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminUsers", null);
__decorate([
    (0, graphql_1.Query)(() => [admin_models_1.AdminMerchantStatsModel]),
    (0, permissions_decorator_1.Permissions)('users.view', 'reports.view'),
    __param(0, (0, graphql_1.Args)('ids', { type: () => [graphql_1.ID] })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Array]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminMerchantStats", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminUserRowModel),
    (0, permissions_decorator_1.Permissions)('users.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminUser", null);
__decorate([
    (0, graphql_1.Query)(() => [graphql_1.ID]),
    (0, permissions_decorator_1.Permissions)('users.view'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminUserPermissionOverrides", null);
__decorate([
    (0, graphql_1.Query)(() => fee_waiver_model_1.FeeWaiverModel),
    (0, permissions_decorator_1.Permissions)('users.view'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminUserFeeWaiver", null);
__decorate([
    (0, graphql_1.Mutation)(() => fee_waiver_model_1.FeeWaiverModel),
    (0, permissions_decorator_1.Permissions)('users.manage'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('enabled')),
    __param(2, (0, graphql_1.Args)('limit', { type: () => graphql_1.Int })),
    __param(3, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Boolean, Number, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSetUserFeeWaiver", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminProductPageModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminProductsArgs, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminProducts", null);
__decorate([
    (0, graphql_1.Query)(() => String),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminProductPrivateLink", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminServiceRequestPageModel),
    (0, permissions_decorator_1.Permissions)('service-requests.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminServiceRequestsArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminServiceRequests", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminCountryPageModel),
    (0, permissions_decorator_1.Permissions)('countries.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminCountriesArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCountries", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminCityPageModel),
    (0, permissions_decorator_1.Permissions)('cities.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminCitiesArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCities", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminAreaPageModel),
    (0, permissions_decorator_1.Permissions)('areas.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminAreasArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminAreas", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminCountryDetailModel),
    (0, permissions_decorator_1.Permissions)('countries.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCountry", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminLanePageModel),
    (0, permissions_decorator_1.Permissions)('countries.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminLanesArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminShippingLanes", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminTraderPageModel),
    (0, permissions_decorator_1.Permissions)('traders.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminTradersArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminTraders", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('traders.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.TraderInput]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveTrader", null);
__decorate([
    (0, graphql_1.Query)(() => [admin_models_1.AdminLaneOriginModel]),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('countryId', { type: () => Number })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminLanesInto", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminRolePageModel),
    (0, permissions_decorator_1.Permissions)('roles.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminRolesArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminRoles", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminRoleRowModel),
    (0, permissions_decorator_1.Permissions)('roles.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminRole", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminPermissionPageModel),
    (0, permissions_decorator_1.Permissions)('permissions.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminPermissionsArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminPermissions", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminCategoryPageModel),
    (0, permissions_decorator_1.Permissions)('categories.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminContentArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCategories", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminCollectionPageModel),
    (0, permissions_decorator_1.Permissions)('collections.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminContentArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCollections", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminBannerPageModel),
    (0, permissions_decorator_1.Permissions)('banners.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminContentArgs]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminBanners", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminCategoryRowModel),
    (0, permissions_decorator_1.Permissions)('categories.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCategory", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminCollectionRowModel),
    (0, permissions_decorator_1.Permissions)('collections.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCollection", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminBannerRowModel),
    (0, permissions_decorator_1.Permissions)('banners.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminBanner", null);
__decorate([
    (0, graphql_1.Query)(() => [admin_models_1.RoleOptionModel]),
    (0, permissions_decorator_1.Permissions)('users.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminRoleOptions", null);
__decorate([
    (0, graphql_1.Query)(() => [admin_models_1.AccountManagerOptionModel]),
    (0, permissions_decorator_1.Permissions)('users.assignManager'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminAccountManagerOptions", null);
__decorate([
    (0, graphql_1.Query)(() => [String]),
    (0, permissions_decorator_1.Permissions)('permissions.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminPermissionGroups", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('exchangeRates.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.UpdateCountryCurrencyInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminUpdateCountryCurrency", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExchangeRateSyncResultModel),
    (0, permissions_decorator_1.Permissions)('exchangeRates.manage'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSyncExchangeRates", null);
__decorate([
    (0, graphql_1.Query)(() => [admin_models_1.ExchangeRateHistoryRowModel]),
    (0, permissions_decorator_1.Permissions)('exchangeRates.manage'),
    __param(0, (0, graphql_1.Args)('countryId', { type: () => graphql_1.Int, nullable: true })),
    __param(1, (0, graphql_1.Args)('limit', { type: () => graphql_1.Int, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminExchangeRateHistory", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('shippingLanes.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.UpdateCountryFeesInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminUpdateCountryFees", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('shippingLanes.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.UpsertLaneInput]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminUpsertLane", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('service-requests.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.ServiceRequestUpdateInput]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminUpdateServiceRequest", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('shippingLanes.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminDeleteLane", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('roles.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminDeleteRole", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('permissions.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminDeletePermission", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('users.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.SetUserRolesInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSetUserRoles", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('countries.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.CountryInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCreateCountry", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('countries.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.CountryInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminEditCountry", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('cities.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.CityInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCreateCity", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('cities.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.CityInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminEditCity", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('areas.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AreaInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminCreateArea", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('areas.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AreaInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminEditArea", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('categories.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.CategoryInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveCategory", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('collections.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.CollectionInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveCollection", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('banners.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.BannerInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveBanner", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('shippingLanes.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.LaneInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveLane", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('roles.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.RoleInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveRole", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('permissions.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.PermissionInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSavePermission", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('users.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.UserInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveUser", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('users.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminSetPasswordInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSetUserPassword", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('users.manage'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('permissionIds', { type: () => [graphql_1.ID] })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Array, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSetUserPermissionOverrides", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('users.assignManager'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AssignAccountManagerInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminAssignAccountManager", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('users.setStatus'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('active', { type: () => Boolean })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Boolean, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSetUserActive", null);
__decorate([
    (0, graphql_1.Mutation)(() => String),
    (0, permissions_decorator_1.Permissions)('users.accessLink'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminMintAccessLink", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminProductFormDataModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminProductForm", null);
__decorate([
    (0, graphql_1.Query)(() => [admin_models_1.AdminMerchantOptionModel]),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('search', { type: () => String, nullable: true })),
    __param(2, (0, graphql_1.Args)('limit', { type: () => graphql_1.Int, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminProductMerchants", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.ProductInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveProduct", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminProductHeaderModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminProductHeader", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('products.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.ProductContentInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveProductContent", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('products.skus'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.ProductMarketsInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSaveProductMarkets", null);
__decorate([
    (0, graphql_1.Query)(() => [admin_models_1.AdminStockSkuModel]),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminProductStock", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminSkuStockDetailModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(2, (0, graphql_1.Args)('skuId', { type: () => graphql_1.ID })),
    __param(3, (0, graphql_1.Args)('limit', { type: () => graphql_1.Int, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, String, Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSkuStock", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminProductStockMovementsModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(2, (0, graphql_1.Args)('limit', { type: () => graphql_1.Int, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, Number]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminProductStockMovements", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.AdminStockSkuModel),
    (0, permissions_decorator_1.Permissions)('products.stock'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, graphql_1.Args)('input')),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, admin_args_1.SkuStockInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminAdjustSkuStock", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.ProductStatusModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminProductStatus", null);
__decorate([
    (0, graphql_1.Mutation)(() => String),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.ProductTransitionInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminTransitionProduct", null);
__decorate([
    (0, graphql_1.Mutation)(() => String),
    (0, permissions_decorator_1.Permissions)('products.publish'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminPublishProduct", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('products.manage'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, graphql_1.Args)('available', { type: () => Boolean })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Boolean, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminSetProductAvailability", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.DeletePreviewModel),
    (0, permissions_decorator_1.Permissions)('archive.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.ArchiveInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminArchivePreview", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ArchiveResultModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.ArchiveInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminArchive", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ArchiveResultModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.ArchiveManyInput, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminArchiveMany", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ArchiveResultModel),
    (0, permissions_decorator_1.Permissions)('archive.restore'),
    __param(0, (0, graphql_1.Args)('batchId')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminRestore", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.BulkArchiveOpSummaryModel),
    (0, permissions_decorator_1.Permissions)('archive.restore'),
    __param(0, (0, graphql_1.Args)('batchIds', { type: () => [String] })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Array, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminRestoreMany", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.PurgePreviewModel),
    (0, permissions_decorator_1.Permissions)('archive.purge'),
    __param(0, (0, graphql_1.Args)('batchId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminPurgePreview", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ArchiveResultModel),
    (0, permissions_decorator_1.Permissions)('archive.purge'),
    __param(0, (0, graphql_1.Args)('batchId')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminPurge", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.BulkArchiveOpSummaryModel),
    (0, permissions_decorator_1.Permissions)('archive.purge'),
    __param(0, (0, graphql_1.Args)('batchIds', { type: () => [String] })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Array, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminPurgeMany", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminArchivePageModel),
    (0, permissions_decorator_1.Permissions)('archive.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminArchiveArgs, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminArchiveList", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.AdminActivityPageModel),
    (0, permissions_decorator_1.Permissions)('activity.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminActivityArgs, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminActivityLog", null);
__decorate([
    (0, graphql_1.Query)(() => [admin_models_1.AdminActivityActorModel]),
    (0, permissions_decorator_1.Permissions)('activity.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('search', { type: () => String, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminActivityActors", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExportJobModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_args_1.AdminExportArgs, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminStartExport", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.ExportJobModel),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AdminResolver.prototype, "adminExportJob", null);
exports.AdminResolver = AdminResolver = AdminResolver_1 = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [admin_users_service_1.AdminUsersService,
        admin_merchant_stats_1.AdminMerchantStatsService,
        admin_catalog_service_1.AdminCatalogService,
        admin_access_service_1.AdminAccessService,
        admin_export_service_1.AdminExportService,
        admin_mutations_service_1.AdminMutationsService,
        admin_crud_service_1.AdminCrudService,
        admin_content_service_1.AdminContentService,
        admin_product_service_1.AdminProductService,
        product_status_service_1.ProductStatusService,
        soft_delete_service_1.SoftDeleteService,
        admin_activity_service_1.AdminActivityService,
        authz_service_1.AuthzService,
        wallet_service_1.WalletService,
        invoices_service_1.InvoicesService,
        admin_rate_sync_service_1.AdminRateSyncService,
        fee_waiver_service_1.FeeWaiverService,
        merchant_scope_service_1.MerchantScopeService,
        pdf_document_service_1.PdfDocumentService])
], AdminResolver);
//# sourceMappingURL=admin.resolver.js.map