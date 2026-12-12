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
exports.QsStockSyncResolver = exports.QsStockSyncOutcomeModel = exports.QsStockSyncPlanModel = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const qs_stock_sync_service_1 = require("./qs-stock-sync.service");
let QsStockSyncPlanModel = class QsStockSyncPlanModel {
    skuListIds;
    scanId;
    batchSize;
};
exports.QsStockSyncPlanModel = QsStockSyncPlanModel;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    __metadata("design:type", Array)
], QsStockSyncPlanModel.prototype, "skuListIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QsStockSyncPlanModel.prototype, "scanId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsStockSyncPlanModel.prototype, "batchSize", void 0);
exports.QsStockSyncPlanModel = QsStockSyncPlanModel = __decorate([
    (0, graphql_1.ObjectType)('QsStockSyncPlan')
], QsStockSyncPlanModel);
let QsStockSyncOutcomeModel = class QsStockSyncOutcomeModel {
    skuListId;
    skuId;
    productId;
    skuCode;
    productTitle;
    countryCode;
    accountId;
    before;
    qsQuantity;
    after;
    owners;
    unallocated;
    status;
    message;
};
exports.QsStockSyncOutcomeModel = QsStockSyncOutcomeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QsStockSyncOutcomeModel.prototype, "skuListId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsStockSyncOutcomeModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsStockSyncOutcomeModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsStockSyncOutcomeModel.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsStockSyncOutcomeModel.prototype, "productTitle", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsStockSyncOutcomeModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], QsStockSyncOutcomeModel.prototype, "accountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], QsStockSyncOutcomeModel.prototype, "before", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], QsStockSyncOutcomeModel.prototype, "qsQuantity", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], QsStockSyncOutcomeModel.prototype, "after", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsStockSyncOutcomeModel.prototype, "owners", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], QsStockSyncOutcomeModel.prototype, "unallocated", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsStockSyncOutcomeModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsStockSyncOutcomeModel.prototype, "message", void 0);
exports.QsStockSyncOutcomeModel = QsStockSyncOutcomeModel = __decorate([
    (0, graphql_1.ObjectType)('QsStockSyncOutcome')
], QsStockSyncOutcomeModel);
let QsStockSyncResolver = class QsStockSyncResolver {
    sync;
    constructor(sync) {
        this.sync = sync;
    }
    async qsStockSyncPlan() {
        return { ...(await this.sync.plan()), batchSize: qs_stock_sync_service_1.QsStockSyncService.BATCH_MAX };
    }
    qsStockScan(me, scanId, chunk, skuListIds) {
        return this.sync.scan(skuListIds, scanId, chunk, me.id);
    }
    qsStockApply(me, scanId, chunk) {
        return this.sync.applyScan(scanId, chunk, me.id);
    }
    async qsStockSyncRow(me, skuId) {
        return this.sync.syncOne(await this.sync.listIdForSku(skuId), me.id);
    }
};
exports.QsStockSyncResolver = QsStockSyncResolver;
__decorate([
    (0, graphql_1.Query)(() => QsStockSyncPlanModel, {
        description: 'Every physical SKU of an approved admin product — what a bulk scan covers — and a fresh scan id. Ids only.',
    }),
    (0, permissions_decorator_1.Permissions)('stock.sync'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], QsStockSyncResolver.prototype, "qsStockSyncPlan", null);
__decorate([
    (0, graphql_1.Mutation)(() => [QsStockSyncOutcomeModel], {
        description: 'SCAN one batch (≤ 100 physical SKUs) against QS. Writes NOTHING to stock; the findings are held server-side under the scan id for qsStockApply.',
    }),
    (0, permissions_decorator_1.Permissions)('stock.sync'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('scanId', { type: () => graphql_1.ID })),
    __param(2, (0, graphql_1.Args)('chunk', { type: () => graphql_1.Int })),
    __param(3, (0, graphql_1.Args)('skuListIds', { type: () => [graphql_1.ID] })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Number, Array]),
    __metadata("design:returntype", Promise)
], QsStockSyncResolver.prototype, "qsStockScan", null);
__decorate([
    (0, graphql_1.Mutation)(() => [QsStockSyncOutcomeModel], {
        description: 'APPLY chunk `chunk` of a scan: writes exactly what the scan found, each SKU guarded by the figures seen at scan time. Needs stock.sync-apply.',
    }),
    (0, permissions_decorator_1.Permissions)('stock.sync-apply'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('scanId', { type: () => graphql_1.ID })),
    __param(2, (0, graphql_1.Args)('chunk', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Number]),
    __metadata("design:returntype", Promise)
], QsStockSyncResolver.prototype, "qsStockApply", null);
__decorate([
    (0, graphql_1.Mutation)(() => [QsStockSyncOutcomeModel], {
        description: 'The row Syncing button: scan + apply of ONE SKU (the owner row `skuId`), behind its own confirmation. One owner → row + total; several → total only, the rest is unallocated.',
    }),
    (0, permissions_decorator_1.Permissions)('stock.sync'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('skuId', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], QsStockSyncResolver.prototype, "qsStockSyncRow", null);
exports.QsStockSyncResolver = QsStockSyncResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [qs_stock_sync_service_1.QsStockSyncService])
], QsStockSyncResolver);
//# sourceMappingURL=qs-stock-sync.resolver.js.map