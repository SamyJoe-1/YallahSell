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
var MerchantProductsResolver_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MerchantProductsResolver = exports.SaveMyProductsInput = exports.MarketplacePickFiltersModel = exports.PickerCountryModel = exports.PickerCategoryModel = exports.MarketplacePickArgs = exports.MarketplacePickPageModel = exports.MarketplacePickRowModel = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const soft_delete_service_1 = require("../soft-delete/soft-delete.service");
const app_exception_1 = require("../common/errors/app.exception");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const merchant_scope_1 = require("../scope/merchant-scope");
const class_validator_2 = require("class-validator");
const catalog_service_1 = require("../catalog/catalog.service");
const catalog_search_service_1 = require("../catalog/catalog.search.service");
const catalog_mappers_1 = require("../catalog/catalog.mappers");
const catalog_models_1 = require("../catalog/catalog.models");
const product_status_1 = require("../catalog/product-status");
let MarketplacePickRowModel = class MarketplacePickRowModel {
    card;
    saved;
};
exports.MarketplacePickRowModel = MarketplacePickRowModel;
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.ProductCardModel),
    __metadata("design:type", catalog_models_1.ProductCardModel)
], MarketplacePickRowModel.prototype, "card", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], MarketplacePickRowModel.prototype, "saved", void 0);
exports.MarketplacePickRowModel = MarketplacePickRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], MarketplacePickRowModel);
let MarketplacePickPageModel = class MarketplacePickPageModel {
    rows;
    total;
};
exports.MarketplacePickPageModel = MarketplacePickPageModel;
__decorate([
    (0, graphql_1.Field)(() => [MarketplacePickRowModel]),
    __metadata("design:type", Array)
], MarketplacePickPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], MarketplacePickPageModel.prototype, "total", void 0);
exports.MarketplacePickPageModel = MarketplacePickPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], MarketplacePickPageModel);
let MarketplacePickArgs = class MarketplacePickArgs {
    merchantId;
    search;
    category;
    country;
    locale = catalog_models_1.Locale.en;
    page;
    perPage;
};
exports.MarketplacePickArgs = MarketplacePickArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_2.IsNumberString)(),
    __metadata("design:type", String)
], MarketplacePickArgs.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], MarketplacePickArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], MarketplacePickArgs.prototype, "category", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(8),
    __metadata("design:type", String)
], MarketplacePickArgs.prototype, "country", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.Locale, { defaultValue: catalog_models_1.Locale.en }),
    (0, class_validator_1.IsEnum)(catalog_models_1.Locale),
    __metadata("design:type", String)
], MarketplacePickArgs.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], MarketplacePickArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(60),
    __metadata("design:type", Number)
], MarketplacePickArgs.prototype, "perPage", void 0);
exports.MarketplacePickArgs = MarketplacePickArgs = __decorate([
    (0, graphql_1.InputType)()
], MarketplacePickArgs);
let PickerCategoryModel = class PickerCategoryModel {
    slug;
    name;
};
exports.PickerCategoryModel = PickerCategoryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PickerCategoryModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PickerCategoryModel.prototype, "name", void 0);
exports.PickerCategoryModel = PickerCategoryModel = __decorate([
    (0, graphql_1.ObjectType)()
], PickerCategoryModel);
let PickerCountryModel = class PickerCountryModel {
    code;
    name;
    flagSvg;
};
exports.PickerCountryModel = PickerCountryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PickerCountryModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PickerCountryModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PickerCountryModel.prototype, "flagSvg", void 0);
exports.PickerCountryModel = PickerCountryModel = __decorate([
    (0, graphql_1.ObjectType)()
], PickerCountryModel);
let MarketplacePickFiltersModel = class MarketplacePickFiltersModel {
    categories;
    countries;
};
exports.MarketplacePickFiltersModel = MarketplacePickFiltersModel;
__decorate([
    (0, graphql_1.Field)(() => [PickerCategoryModel]),
    __metadata("design:type", Array)
], MarketplacePickFiltersModel.prototype, "categories", void 0);
__decorate([
    (0, graphql_1.Field)(() => [PickerCountryModel]),
    __metadata("design:type", Array)
], MarketplacePickFiltersModel.prototype, "countries", void 0);
exports.MarketplacePickFiltersModel = MarketplacePickFiltersModel = __decorate([
    (0, graphql_1.ObjectType)()
], MarketplacePickFiltersModel);
let SaveMyProductsInput = class SaveMyProductsInput {
    merchantId;
    ids;
};
exports.SaveMyProductsInput = SaveMyProductsInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_2.IsNumberString)(),
    __metadata("design:type", String)
], SaveMyProductsInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], SaveMyProductsInput.prototype, "ids", void 0);
exports.SaveMyProductsInput = SaveMyProductsInput = __decorate([
    (0, graphql_1.InputType)()
], SaveMyProductsInput);
let MerchantProductsResolver = MerchantProductsResolver_1 = class MerchantProductsResolver {
    db;
    cache;
    archive;
    catalog;
    search;
    scope;
    constructor(db, cache, archive, catalog, search, scope) {
        this.db = db;
        this.cache = cache;
        this.archive = archive;
        this.catalog = catalog;
        this.search = search;
        this.scope = scope;
    }
    async target(me, merchantId) {
        if (!merchantId || merchantId === me.id.toString())
            return me.id;
        const sc = await this.scope.resolve(me.id, {
            all: 'products.viewAll',
            agency: 'products.viewAgency',
            self: 'products.view',
        });
        if (sc.kind !== 'agency')
            throw app_exception_1.AppException.forbidden();
        const t = BigInt(merchantId);
        (0, merchant_scope_1.assertMember)(sc, t, 'Merchant');
        return t;
    }
    static pickable() {
        return {
            deletedAt: null,
            status: product_status_1.PUBLIC_STATUS,
            availability: true,
            isDropshipping: true,
        };
    }
    async merchantPickerFilters(locale) {
        const f = await this.catalog.facets(locale);
        return {
            categories: f.categories.map((c) => ({ slug: c.slug, name: c.name })),
            countries: f.countries.map((c) => ({
                code: c.code,
                name: c.name,
                flagSvg: c.flagSvg ?? undefined,
            })),
        };
    }
    async merchantMarketplaceProducts(input, me) {
        const and = [
            { deletedAt: null },
            { status: product_status_1.PUBLIC_STATUS },
            { availability: true },
            { isDropshipping: true },
        ];
        if (input.category)
            and.push({ category: { slug: input.category } });
        if (input.country) {
            and.push({
                offers: {
                    some: { active: true, country: { code: input.country.toLowerCase() } },
                },
            });
        }
        const q = input.search?.trim();
        if (q) {
            const ids = new Set(await this.search.matchIds(q));
            if (/^\d{1,10}$/.test(q))
                ids.add(Number(q));
            and.push({ id: { in: [...ids] } });
        }
        const where = { AND: and };
        const [total, rows] = await Promise.all([
            this.db.product.count({ where }),
            this.db.product.findMany({
                where,
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                skip: (input.page - 1) * input.perPage,
                take: input.perPage,
                select: catalog_service_1.CARD_SELECT,
            }),
        ]);
        const saved = rows.length
            ? await this.db.$queryRawUnsafe(`SELECT product_id FROM merchant_saved_products WHERE merchant_id = ? AND product_id IN (${rows
                .map(() => '?')
                .join(',')})`, await this.target(me, input.merchantId), ...rows.map((r) => r.id))
            : [];
        const savedSet = new Set(saved.map((s) => Number(s.product_id)));
        return {
            total,
            rows: rows.map((r) => ({
                card: (0, catalog_mappers_1.toProductCard)(r, input.locale),
                saved: savedSet.has(r.id),
            })),
        };
    }
    async merchantSaveProducts(input, me) {
        const owner = await this.target(me, input.merchantId);
        const ids = [...new Set(input.ids)];
        const ok = await this.db.product.findMany({
            where: { id: { in: ids }, ...MerchantProductsResolver_1.pickable() },
            select: { id: true },
        });
        if (ok.length === 0) {
            throw app_exception_1.AppException.validation('None of those products can be added.');
        }
        const placeholders = ok.map(() => '(?, ?)').join(',');
        await this.db.$executeRawUnsafe(`INSERT IGNORE INTO merchant_saved_products (merchant_id, product_id) VALUES ${placeholders}`, ...ok.flatMap((r) => [owner, r.id]));
        await this.cache.bumpVersion('admincount');
        return ok.length;
    }
    async merchantDeleteMyProduct(productId, merchantId, me) {
        const owner = await this.target(me, merchantId);
        const removed = await this.db.$executeRawUnsafe('DELETE FROM merchant_saved_products WHERE merchant_id = ? AND product_id = ?', owner, productId);
        if (removed > 0) {
            await this.cache.bumpVersion('admincount');
            return true;
        }
        const [mySkus, created] = await Promise.all([
            this.db.productSku.findMany({
                where: { productId, merchantId: owner, deletedAt: null },
                select: { id: true },
            }),
            this.db.product.findFirst({
                where: { id: productId, deletedAt: null, createdBy: owner },
                select: { id: true },
            }),
        ]);
        if (mySkus.length === 0 && !created) {
            throw app_exception_1.AppException.forbidden('This product is not in your My Products list.');
        }
        const [others] = await this.db.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM product_skus
        WHERE product_id = ? AND deleted_at IS NULL
          AND (merchant_id IS NULL OR merchant_id <> ?)`, productId, owner);
        if (created && Number(others?.n ?? 0) === 0) {
            await this.archive.archive('product', String(productId), me.id);
        }
        else if (mySkus.length > 0) {
            await this.archive.archiveMany('sku', mySkus.map((s) => String(s.id)), me.id);
        }
        else {
            throw app_exception_1.AppException.forbidden('This product is shared with other sellers, so it cannot be deleted.');
        }
        await this.cache.bumpVersion('admincount');
        return true;
    }
};
exports.MerchantProductsResolver = MerchantProductsResolver;
__decorate([
    (0, graphql_1.Query)(() => MarketplacePickFiltersModel),
    (0, permissions_decorator_1.Permissions)('products.request'),
    __param(0, (0, graphql_1.Args)('locale', { type: () => catalog_models_1.Locale, defaultValue: catalog_models_1.Locale.en })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], MerchantProductsResolver.prototype, "merchantPickerFilters", null);
__decorate([
    (0, graphql_1.Query)(() => MarketplacePickPageModel),
    (0, permissions_decorator_1.Permissions)('products.request'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [MarketplacePickArgs, Object]),
    __metadata("design:returntype", Promise)
], MerchantProductsResolver.prototype, "merchantMarketplaceProducts", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('products.request'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SaveMyProductsInput, Object]),
    __metadata("design:returntype", Promise)
], MerchantProductsResolver.prototype, "merchantSaveProducts", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('products.request'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, graphql_1.Args)('merchantId', { type: () => String, nullable: true })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], MerchantProductsResolver.prototype, "merchantDeleteMyProduct", null);
exports.MerchantProductsResolver = MerchantProductsResolver = MerchantProductsResolver_1 = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        soft_delete_service_1.SoftDeleteService,
        catalog_service_1.CatalogService,
        catalog_search_service_1.CatalogSearchService,
        merchant_scope_service_1.MerchantScopeService])
], MerchantProductsResolver);
//# sourceMappingURL=admin.merchant-products.resolver.js.map