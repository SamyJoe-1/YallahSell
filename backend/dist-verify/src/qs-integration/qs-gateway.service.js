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
var QsGateway_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsGateway = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const qs_account_service_1 = require("./qs-account.service");
let QsGateway = QsGateway_1 = class QsGateway {
    accounts;
    db;
    logger = new common_1.Logger(QsGateway_1.name);
    constructor(accounts, db) {
        this.accounts = accounts;
        this.db = db;
    }
    createOrder(accountId, p, orderId) {
        const summary = `ref=${p.reference} cod=${p.cod_amount} items=${p.items
            .map((i) => `${i.sku}x${i.pieces}`)
            .join(',')}`;
        return this.run(accountId, 'orders/create', orderId, summary, (c) => c.createOrder(p));
    }
    latestStatus(accountId, awb) {
        return this.run(accountId, 'status/latest', null, `awb=${awb}`, (c) => c.latestStatus(awb));
    }
    statusHistory(accountId, awb) {
        return this.run(accountId, 'status/history', null, `awb=${awb}`, (c) => c.statusHistory(awb));
    }
    bulkTracking(accountId, awbs) {
        return this.run(accountId, 'bulk/tracking', null, `${awbs.length} awbs`, (c) => c.bulkTracking(awbs));
    }
    productQuantity(accountId, sku) {
        return this.run(accountId, 'product/quantity', null, `sku=${sku}`, (c) => c.productQuantity(sku));
    }
    bulkProductQuantity(accountId, skus) {
        return this.run(accountId, 'bulk/product/quantity', null, `${skus.length} skus`, (c) => c.bulkProductQuantity(skus));
    }
    updateProductName(accountId, sku, name) {
        return this.run(accountId, 'product/update', null, `sku=${sku}`, (c) => c.updateProductName(sku, name));
    }
    async run(accountId, endpoint, orderId, summary, fn) {
        const client = await this.accounts.client(accountId);
        const t0 = Date.now();
        const r = await fn(client);
        const ms = Date.now() - t0;
        void this.log(accountId, endpoint, orderId, summary, r, ms);
        return r;
    }
    async log(accountId, endpoint, orderId, summary, r, ms) {
        try {
            const response = JSON.stringify(r.raw ?? null).slice(0, 4000);
            await this.db.$executeRaw `
        INSERT INTO qs_call_log
          (endpoint, order_id, account_id, http_status, ok, qs_code, duration_ms, request, response, error)
        VALUES (${endpoint}, ${orderId}, ${accountId}, ${r.ok || r.kind !== 'network' ? 200 : null},
                ${r.ok ? 1 : 0}, ${r.ok ? null : r.code}, ${ms}, ${summary.slice(0, 2000)},
                ${response}, ${r.ok ? null : r.message.slice(0, 500)})`;
        }
        catch (e) {
            this.logger.warn(`qs_call_log write failed: ${e.message}`);
        }
    }
};
exports.QsGateway = QsGateway;
exports.QsGateway = QsGateway = QsGateway_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [qs_account_service_1.QsAccountService,
        catalog_prisma_service_1.CatalogPrismaService])
], QsGateway);
//# sourceMappingURL=qs-gateway.service.js.map