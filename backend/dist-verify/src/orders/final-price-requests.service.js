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
Object.defineProperty(exports, "__esModule", { value: true });
exports.FinalPriceRequestsService = void 0;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const actor_label_service_1 = require("./actor-label.service");
const order_items_service_1 = require("./order-items.service");
const orders_cache_1 = require("./orders.cache");
const cache_service_1 = require("../cache/cache.service");
let FinalPriceRequestsService = class FinalPriceRequestsService {
    db;
    items;
    activity;
    actorLabels;
    cache;
    constructor(db, items, activity, actorLabels, cache) {
        this.db = db;
        this.items = items;
        this.activity = activity;
        this.actorLabels = actorLabels;
        this.cache = cache;
    }
    async request(orderId, total, actorId) {
        let value;
        try {
            value = new generated_1.Prisma.Decimal(total);
        }
        catch {
            throw app_exception_1.AppException.validation('Enter a valid price');
        }
        if (value.isNegative()) {
            throw app_exception_1.AppException.validation('Final price cannot be negative');
        }
        const actorLabel = await this.actorLabels.labelFor(actorId);
        await this.db.$transaction(async (tx) => {
            const order = await tx.order.findFirst({
                where: { id: orderId, deletedAt: null },
                select: {
                    id: true,
                    closedAt: true,
                    primaryTotal: true,
                    grandTotal: true,
                    finalTotal: true,
                },
            });
            if (!order)
                throw app_exception_1.AppException.notFound('Order not found');
            if (order.closedAt) {
                throw app_exception_1.AppException.validation('This order is closed — its final price can no longer change');
            }
            if (value.lessThan(order.primaryTotal)) {
                throw app_exception_1.AppException.validation(`The final price cannot be below the order total (${order.primaryTotal.toFixed(2)})`);
            }
            const current = order.finalTotal ?? order.grandTotal;
            if (value.equals(current)) {
                throw app_exception_1.AppException.validation('That is already the final price of this order');
            }
            await tx.orderFinalPriceRequest.deleteMany({
                where: { orderId, status: { in: ['pending', 'rejected'] } },
            });
            await tx.orderFinalPriceRequest.create({
                data: {
                    orderId,
                    requestedBy: actorId,
                    oldTotal: current,
                    newTotal: value,
                },
            });
            this.activity.record({
                action: 'order.final_total_requested',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `Final price change requested: ${current.toFixed(2)} → ${value.toFixed(2)}`,
                diff: { finalTotal: [current.toFixed(2), value.toFixed(2)] },
                actorId,
                actorLabel,
            });
        });
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
    }
    async decide(requestId, approve, reason, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        const cleanReason = reason?.trim() ? reason.trim().slice(0, 500) : null;
        const orderId = await this.db.$transaction(async (tx) => {
            const claimed = await tx.orderFinalPriceRequest.updateMany({
                where: { id: requestId, status: 'pending' },
                data: {
                    status: approve ? 'approved' : 'rejected',
                    decidedBy: actorId,
                    decidedAt: new Date(),
                    rejectReason: approve ? null : cleanReason,
                },
            });
            if (claimed.count !== 1) {
                throw app_exception_1.AppException.validation('This request was already decided or replaced by a newer one');
            }
            const row = await tx.orderFinalPriceRequest.findUniqueOrThrow({
                where: { id: requestId },
            });
            if (approve) {
                await this.items.applyFinalTotal(tx, row.orderId, row.newTotal.toFixed(2), actorId, actorLabel);
            }
            else {
                this.activity.record({
                    action: 'order.final_total_rejected',
                    entityType: 'order',
                    entityId: row.orderId,
                    entityLabel: String(row.orderId),
                    summary: `Final price request rejected (${row.oldTotal.toFixed(2)} → ${row.newTotal.toFixed(2)})${cleanReason ? `: ${cleanReason}` : ''}`,
                    diff: {},
                    actorId,
                    actorLabel,
                });
            }
            return row.orderId;
        });
        if (approve)
            await this.items.afterFinalTotalChange(orderId);
        else
            await (0, orders_cache_1.bumpOrderViews)(this.cache);
        return { orderId };
    }
    async latestForOrder(orderId) {
        const row = await this.db.orderFinalPriceRequest.findFirst({
            where: { orderId },
            orderBy: { id: 'desc' },
        });
        return row ? this.view(row) : null;
    }
    async byId(id) {
        const row = await this.db.orderFinalPriceRequest.findUnique({
            where: { id },
        });
        return row ? this.view(row) : null;
    }
    async pendingByOrder(orderIds) {
        if (orderIds.length === 0)
            return new Map();
        const rows = await this.db.orderFinalPriceRequest.findMany({
            where: { orderId: { in: orderIds }, status: 'pending' },
            select: { id: true, orderId: true },
        });
        return new Map(rows.map((r) => [r.orderId.toString(), r.id.toString()]));
    }
    async view(r) {
        const [requestedByName, decidedByName] = await Promise.all([
            this.actorLabels.labelFor(r.requestedBy),
            r.decidedBy ? this.actorLabels.labelFor(r.decidedBy) : null,
        ]);
        return {
            id: r.id.toString(),
            orderId: r.orderId.toString(),
            status: r.status,
            oldTotal: r.oldTotal.toFixed(2),
            newTotal: r.newTotal.toFixed(2),
            rejectReason: r.rejectReason,
            requestedById: r.requestedBy.toString(),
            requestedByName,
            decidedByName,
            createdAt: r.createdAt,
            decidedAt: r.decidedAt,
        };
    }
};
exports.FinalPriceRequestsService = FinalPriceRequestsService;
exports.FinalPriceRequestsService = FinalPriceRequestsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        order_items_service_1.OrderItemsService,
        activity_service_1.ActivityService,
        actor_label_service_1.ActorLabelService,
        cache_service_1.CacheService])
], FinalPriceRequestsService);
//# sourceMappingURL=final-price-requests.service.js.map