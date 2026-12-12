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
exports.ApiAccessInternalController = exports.InternalSecretGuard = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const api_access_keys_1 = require("./api-access.keys");
const api_access_service_1 = require("./api-access.service");
const api_access_data_service_1 = require("./api-access.data.service");
const api_access_bulk_orders_service_1 = require("./api-access.bulk-orders.service");
let InternalSecretGuard = class InternalSecretGuard {
    config;
    constructor(config) {
        this.config = config;
    }
    canActivate(ctx) {
        const want = this.config.get('API_INTERNAL_SECRET');
        if (!want || want.length < 32)
            throw new common_1.ForbiddenException();
        const got = ctx.switchToHttp().getRequest().headers['x-internal-secret'];
        if (typeof got !== 'string' || !(0, api_access_keys_1.safeEqual)(got, want))
            throw new common_1.ForbiddenException();
        return true;
    }
};
exports.InternalSecretGuard = InternalSecretGuard;
exports.InternalSecretGuard = InternalSecretGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], InternalSecretGuard);
const id = (v) => {
    if (typeof v !== 'string' || !/^\d{1,18}$/.test(v))
        throw new common_1.BadRequestException();
    return BigInt(v);
};
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
let ApiAccessInternalController = class ApiAccessInternalController {
    keys;
    data;
    bulk;
    constructor(keys, data, bulk) {
        this.keys = keys;
        this.data = data;
        this.bulk = bulk;
    }
    async verify(b) {
        if (!isObj(b) || typeof b.hash !== 'string')
            throw new common_1.BadRequestException();
        return { key: await this.keys.verify(b.hash) };
    }
    async logs(b) {
        if (!isObj(b) || !Array.isArray(b.entries))
            throw new common_1.BadRequestException();
        const n = await this.keys.writeLogs(b.entries);
        return { written: n };
    }
    listOrders(b) {
        if (!isObj(b) || !isObj(b.query))
            throw new common_1.BadRequestException();
        return this.data.listOrders(id(b.merchantId), b.query);
    }
    findOrder(b) {
        if (!isObj(b) || !isObj(b.by))
            throw new common_1.BadRequestException();
        const { id: oid, reference } = b.by;
        if ((oid === undefined) === (reference === undefined))
            throw new common_1.BadRequestException();
        return this.data.findOrder(id(b.merchantId), {
            id: typeof oid === 'string' ? oid : undefined,
            reference: typeof reference === 'string' ? reference : undefined,
        });
    }
    productBySku(b) {
        if (!isObj(b) || typeof b.sku !== 'string' || b.sku.length < 1 || b.sku.length > 64) {
            throw new common_1.BadRequestException();
        }
        const source = b.source === 'own' ? 'own' : 'marketplace';
        return this.data.productBySku(id(b.merchantId), b.sku, source);
    }
    bulkImport(b) {
        if (!isObj(b) || !isObj(b.payload))
            throw new common_1.BadRequestException();
        return this.bulk.importOrders(id(b.merchantId), b.payload);
    }
    bulkFind(b) {
        if (!isObj(b) || !isObj(b.payload))
            throw new common_1.BadRequestException();
        return this.bulk.findOrders(id(b.merchantId), b.payload);
    }
    operationalFees() {
        return this.data.operationalFees();
    }
    marketplace(b) {
        if (!isObj(b))
            throw new common_1.BadRequestException();
        const page = Number.isInteger(b.page) ? b.page : 1;
        const country = typeof b.country === 'string' && /^[A-Za-z]{2}$/.test(b.country) ? b.country : undefined;
        if (b.country !== undefined && !country)
            throw new common_1.BadRequestException();
        const search = typeof b.search === 'string' ? b.search : undefined;
        const source = b.source === 'own' ? 'own' : 'marketplace';
        return this.data.marketplace(id(b.merchantId), { source, country, search, page });
    }
};
exports.ApiAccessInternalController = ApiAccessInternalController;
__decorate([
    (0, common_1.Post)('verify'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ApiAccessInternalController.prototype, "verify", null);
__decorate([
    (0, common_1.Post)('logs'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ApiAccessInternalController.prototype, "logs", null);
__decorate([
    (0, common_1.Post)('orders/list'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ApiAccessInternalController.prototype, "listOrders", null);
__decorate([
    (0, common_1.Post)('orders/find'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ApiAccessInternalController.prototype, "findOrder", null);
__decorate([
    (0, common_1.Post)('products/by-sku'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ApiAccessInternalController.prototype, "productBySku", null);
__decorate([
    (0, common_1.Post)('orders/bulk/import'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ApiAccessInternalController.prototype, "bulkImport", null);
__decorate([
    (0, common_1.Post)('orders/bulk/find'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ApiAccessInternalController.prototype, "bulkFind", null);
__decorate([
    (0, common_1.Post)('fees/operational'),
    (0, common_1.HttpCode)(200),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], ApiAccessInternalController.prototype, "operationalFees", null);
__decorate([
    (0, common_1.Post)('products/marketplace'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ApiAccessInternalController.prototype, "marketplace", null);
exports.ApiAccessInternalController = ApiAccessInternalController = __decorate([
    (0, common_1.Controller)('internal/api-access'),
    (0, common_1.UseGuards)(InternalSecretGuard),
    __metadata("design:paramtypes", [api_access_service_1.ApiAccessService,
        api_access_data_service_1.ApiAccessDataService,
        api_access_bulk_orders_service_1.ApiAccessBulkOrdersService])
], ApiAccessInternalController);
//# sourceMappingURL=api-access.internal.controller.js.map