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
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProductBulkResolver = exports.ProductDuplicatesInput = exports.ProductDuplicateModel = exports.BulkProductsResultModel = exports.BulkSkippedProductModel = exports.BulkMoveProductsInput = exports.ProductIdsInput = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const product_status_service_1 = require("../catalog/product-status.service");
const soft_delete_service_1 = require("../soft-delete/soft-delete.service");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
let ProductIdsInput = class ProductIdsInput {
    ids;
};
exports.ProductIdsInput = ProductIdsInput;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], ProductIdsInput.prototype, "ids", void 0);
exports.ProductIdsInput = ProductIdsInput = __decorate([
    (0, graphql_1.InputType)()
], ProductIdsInput);
let BulkMoveProductsInput = class BulkMoveProductsInput extends ProductIdsInput {
    to;
};
exports.BulkMoveProductsInput = BulkMoveProductsInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(['moderator_approval', 'accepted_admin']),
    __metadata("design:type", String)
], BulkMoveProductsInput.prototype, "to", void 0);
exports.BulkMoveProductsInput = BulkMoveProductsInput = __decorate([
    (0, graphql_1.InputType)()
], BulkMoveProductsInput);
let BulkSkippedProductModel = class BulkSkippedProductModel {
    id;
    title;
    reason;
};
exports.BulkSkippedProductModel = BulkSkippedProductModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkSkippedProductModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkSkippedProductModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkSkippedProductModel.prototype, "reason", void 0);
exports.BulkSkippedProductModel = BulkSkippedProductModel = __decorate([
    (0, graphql_1.ObjectType)()
], BulkSkippedProductModel);
let BulkProductsResultModel = class BulkProductsResultModel {
    done;
    skipped;
};
exports.BulkProductsResultModel = BulkProductsResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkProductsResultModel.prototype, "done", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BulkSkippedProductModel]),
    __metadata("design:type", Array)
], BulkProductsResultModel.prototype, "skipped", void 0);
exports.BulkProductsResultModel = BulkProductsResultModel = __decorate([
    (0, graphql_1.ObjectType)()
], BulkProductsResultModel);
let ProductDuplicateModel = class ProductDuplicateModel {
    id;
    title;
    status;
    thumbnail;
};
exports.ProductDuplicateModel = ProductDuplicateModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProductDuplicateModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductDuplicateModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductDuplicateModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ProductDuplicateModel.prototype, "thumbnail", void 0);
exports.ProductDuplicateModel = ProductDuplicateModel = __decorate([
    (0, graphql_1.ObjectType)()
], ProductDuplicateModel);
let ProductDuplicatesInput = class ProductDuplicatesInput {
    title;
    excludeId;
};
exports.ProductDuplicatesInput = ProductDuplicatesInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductDuplicatesInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductDuplicatesInput.prototype, "excludeId", void 0);
exports.ProductDuplicatesInput = ProductDuplicatesInput = __decorate([
    (0, graphql_1.InputType)()
], ProductDuplicatesInput);
let ProductBulkResolver = class ProductBulkResolver {
    db;
    status;
    archive;
    authz;
    constructor(db, status, archive, authz) {
        this.db = db;
        this.status = status;
        this.archive = archive;
        this.authz = authz;
    }
    async adminBulkDeleteProducts(input, me) {
        const ids = [...new Set(input.ids)];
        const rows = await this.db.product.findMany({
            where: { id: { in: ids }, deletedAt: null },
            select: { id: true, titleEn: true, status: true },
        });
        const byId = new Map(rows.map((r) => [r.id, r]));
        const skipped = [];
        const eligible = [];
        for (const id of ids) {
            const r = byId.get(id);
            if (!r) {
                skipped.push({ id, title: `#${id}`, reason: 'Not found or already deleted.' });
            }
            else if (r.status === 'accepted_admin') {
                skipped.push({
                    id,
                    title: r.titleEn,
                    reason: 'Approved (live or hidden) products cannot be bulk deleted.',
                });
            }
            else {
                eligible.push(id);
            }
        }
        if (eligible.length > 0) {
            await this.archive.archiveMany('product', eligible.map(String), me.id);
        }
        return { done: eligible.length, skipped };
    }
    async adminBulkMoveProducts(input, me) {
        const ids = [...new Set(input.ids)];
        const rows = await this.db.product.findMany({
            where: { id: { in: ids }, deletedAt: null },
            select: { id: true, titleEn: true, status: true },
        });
        const byId = new Map(rows.map((r) => [r.id, r]));
        const skipped = [];
        let done = 0;
        for (const id of ids) {
            const r = byId.get(id);
            if (!r) {
                skipped.push({ id, title: `#${id}`, reason: 'Not found.' });
                continue;
            }
            if (r.status === input.to) {
                skipped.push({ id, title: r.titleEn, reason: 'Already in that status.' });
                continue;
            }
            try {
                await this.status.transition(id, input.to, me.id);
                done++;
            }
            catch (e) {
                skipped.push({
                    id,
                    title: r.titleEn,
                    reason: e instanceof Error ? e.message : 'Could not be moved.',
                });
            }
        }
        return { done, skipped };
    }
    async adminProductDuplicates(input, me) {
        const title = input.title.trim();
        if (title.length < 3)
            return [];
        if (title.length > 255)
            throw app_exception_1.AppException.validation('Title is too long.');
        const like = `%${title.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        const exclude = input.excludeId ?? 0;
        const staff = await this.authz.hasAll(me.id, ['products.manage']);
        const scope = staff ? '' : `AND p.status = 'accepted_admin'`;
        const rows = await this.db.$queryRawUnsafe(`SELECT p.id, p.title_en, p.status,
              p.thumbnail AS thumbnail,
              MATCH(p.title_ar, p.title_en, p.title_ru) AGAINST (? IN NATURAL LANGUAGE MODE) AS score
         FROM products p
        WHERE p.deleted_at IS NULL
          AND p.id <> ? ${scope}
          AND ( MATCH(p.title_ar, p.title_en, p.title_ru) AGAINST (? IN NATURAL LANGUAGE MODE)
                OR p.title_en LIKE ? OR p.title_ar LIKE ? OR p.title_ru LIKE ? )
        ORDER BY score DESC, p.id DESC
        LIMIT 8`, title, exclude, title, like, like, like);
        return rows.map((r) => ({
            id: Number(r.id),
            title: r.title_en,
            status: r.status,
            thumbnail: r.thumbnail,
        }));
    }
};
exports.ProductBulkResolver = ProductBulkResolver;
__decorate([
    (0, graphql_1.Mutation)(() => BulkProductsResultModel),
    (0, permissions_decorator_1.Permissions)('products.delete'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ProductIdsInput, Object]),
    __metadata("design:returntype", Promise)
], ProductBulkResolver.prototype, "adminBulkDeleteProducts", null);
__decorate([
    (0, graphql_1.Mutation)(() => BulkProductsResultModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [BulkMoveProductsInput, Object]),
    __metadata("design:returntype", Promise)
], ProductBulkResolver.prototype, "adminBulkMoveProducts", null);
__decorate([
    (0, graphql_1.Query)(() => [ProductDuplicateModel]),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ProductDuplicatesInput, Object]),
    __metadata("design:returntype", Promise)
], ProductBulkResolver.prototype, "adminProductDuplicates", null);
exports.ProductBulkResolver = ProductBulkResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        product_status_service_1.ProductStatusService,
        soft_delete_service_1.SoftDeleteService,
        authz_service_1.AuthzService])
], ProductBulkResolver);
//# sourceMappingURL=admin.product-bulk.resolver.js.map