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
var AutoDispatchService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AutoDispatchService = exports.AUTO_DISPATCH_SHAPES = exports.AUTO_DISPATCH_MERCHANT_IDS = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_mutations_service_1 = require("../orders/order-mutations.service");
exports.AUTO_DISPATCH_MERCHANT_IDS = new Set(['47']);
exports.AUTO_DISPATCH_SHAPES = [
    { type: 'logistic' },
    {
        type: 'drop_shipping',
        dropProfileId: { not: null },
        callCenterOn: false,
        logisticOn: true,
    },
];
let AutoDispatchService = class AutoDispatchService {
    static { AutoDispatchService_1 = this; }
    db;
    mutations;
    static logger = new common_1.Logger(AutoDispatchService_1.name);
    constructor(db, mutations) {
        this.db = db;
        this.mutations = mutations;
    }
    async run(orderIds) {
        if (orderIds.length === 0 || exports.AUTO_DISPATCH_MERCHANT_IDS.size === 0)
            return;
        try {
            const rows = await this.db.order.findMany({
                where: {
                    id: { in: orderIds },
                    status: 'pending',
                    deletedAt: null,
                    OR: exports.AUTO_DISPATCH_SHAPES,
                    merchantId: {
                        in: [...exports.AUTO_DISPATCH_MERCHANT_IDS].map((m) => BigInt(m)),
                    },
                },
                select: { id: true, merchantId: true },
            });
            if (rows.length === 0)
                return;
            const byMerchant = new Map();
            for (const r of rows) {
                const k = r.merchantId.toString();
                const list = byMerchant.get(k) ?? [];
                list.push(r.id);
                byMerchant.set(k, list);
            }
            for (const [merchant, ids] of byMerchant) {
                const actor = BigInt(merchant);
                const toWfd = await this.mutations.bulkTransition(ids, 'wfd', actor, null, null, 'auto');
                const wfdIds = toWfd.outcomes
                    .filter((o) => o.kind === 'moved')
                    .map((o) => BigInt(o.orderId));
                let dip = { moved: 0, failed: 0 };
                if (wfdIds.length > 0) {
                    dip = await this.mutations.bulkTransition(wfdIds, 'dip', actor, null, null, 'auto');
                }
                AutoDispatchService_1.logger.log(`merchant ${merchant}: ${ids.length} fetched → wfd ${toWfd.moved} ` +
                    `(failed ${toWfd.failed}) → dip ${dip.moved} (failed ${dip.failed})`);
            }
        }
        catch (e) {
            AutoDispatchService_1.logger.error(`auto-dispatch failed: ${e instanceof Error ? e.message : String(e)}`);
        }
    }
};
exports.AutoDispatchService = AutoDispatchService;
exports.AutoDispatchService = AutoDispatchService = AutoDispatchService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        order_mutations_service_1.OrderMutationsService])
], AutoDispatchService);
//# sourceMappingURL=auto-dispatch.service.js.map