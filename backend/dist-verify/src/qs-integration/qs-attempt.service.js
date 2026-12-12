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
var QsAttemptService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsAttemptService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const orders_service_1 = require("../orders/orders.service");
let QsAttemptService = QsAttemptService_1 = class QsAttemptService {
    db;
    orders;
    logger = new common_1.Logger(QsAttemptService_1.name);
    constructor(db, orders) {
        this.db = db;
        this.orders = orders;
    }
    async record(orderId, actorId, source, ok, message, awbHint) {
        try {
            const [ship] = await this.db.$queryRaw `SELECT epoch, awb FROM qs_shipments WHERE order_id = ${orderId}
         ORDER BY epoch DESC LIMIT 1`;
            await this.db.$executeRaw `
        INSERT INTO qs_move_attempts (order_id, epoch, source, actor_id, ok, awb, message)
        VALUES (${orderId}, ${ship ? Number(ship.epoch) : 1}, ${source}, ${actorId},
                ${ok ? 1 : 0}, ${awbHint ?? ship?.awb ?? null},
                ${message ? message.slice(0, 500) : null})`;
            await this.orders.invalidateShipFail(orderId);
        }
        catch (e) {
            this.logger.warn(`qs_move_attempts write failed: ${e.message}`);
        }
    }
    async list(f) {
        const conds = [];
        const q = f.search?.trim();
        if (q) {
            conds.push(generated_1.Prisma.sql `(a.awb = ${q} OR a.order_id = ${/^\d+$/.test(q) ? BigInt(q) : 0n})`);
        }
        if (f.from)
            conds.push(generated_1.Prisma.sql `a.created_at >= ${f.from}`);
        if (f.to)
            conds.push(generated_1.Prisma.sql `a.created_at < ${f.to}`);
        if (f.onlyFailed)
            conds.push(generated_1.Prisma.sql `a.ok = 0`);
        const where = conds.length
            ? generated_1.Prisma.sql `WHERE ${generated_1.Prisma.join(conds, ' AND ')}`
            : generated_1.Prisma.empty;
        const [{ n }] = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT COUNT(*) AS n FROM qs_move_attempts a ${where}`);
        const total = Number(n);
        const totalPages = Math.max(1, Math.ceil(total / f.perPage));
        const page = Math.min(f.page, totalPages);
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT a.id, a.order_id, a.epoch, a.source, a.actor_id, a.ok, a.awb,
             a.message, a.created_at,
             s.state AS ship_state, o.status AS order_status
        FROM qs_move_attempts a
        LEFT JOIN qs_shipments s ON s.order_id = a.order_id AND s.epoch = a.epoch
        LEFT JOIN orders o ON o.id = a.order_id
        ${where}
       ORDER BY a.id DESC
       LIMIT ${f.perPage} OFFSET ${(page - 1) * f.perPage}`);
        return {
            items: rows.map((r) => ({
                id: r.id,
                orderId: r.order_id,
                epoch: Number(r.epoch),
                source: r.source,
                actorId: r.actor_id,
                ok: Number(r.ok) === 1,
                awb: r.awb,
                message: r.message,
                createdAt: r.created_at,
                shipmentState: r.ship_state,
                orderStatus: r.order_status,
            })),
            total,
            page,
            totalPages,
        };
    }
    async prune(days = 90) {
        await this.db.$executeRaw `
      DELETE FROM qs_move_attempts
       WHERE created_at < NOW() - INTERVAL ${days} DAY LIMIT 5000`;
    }
};
exports.QsAttemptService = QsAttemptService;
exports.QsAttemptService = QsAttemptService = QsAttemptService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        orders_service_1.OrdersService])
], QsAttemptService);
//# sourceMappingURL=qs-attempt.service.js.map