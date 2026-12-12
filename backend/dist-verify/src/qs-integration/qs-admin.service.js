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
exports.QsAdminService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const qs_gateway_service_1 = require("./qs-gateway.service");
const qs_status_1 = require("./qs-status");
const qs_settings_service_1 = require("./qs-settings.service");
const qs_attempt_service_1 = require("./qs-attempt.service");
const pageInfo = (page, perPage, total) => {
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const p = Math.min(page, totalPages);
    return {
        page: p,
        perPage,
        total,
        totalPages,
        from: total === 0 ? 0 : (p - 1) * perPage + 1,
        to: Math.min(p * perPage, total),
        clamped: p !== page,
    };
};
let QsAdminService = class QsAdminService {
    db;
    gateway;
    settings;
    attemptLog;
    constructor(db, gateway, settings, attemptLog) {
        this.db = db;
        this.gateway = gateway;
        this.settings = settings;
        this.attemptLog = attemptLog;
    }
    async attempts(args) {
        const r = await this.attemptLog.list(args);
        return {
            items: r.items.map((a) => ({
                id: a.id.toString(),
                orderId: a.orderId.toString(),
                epoch: a.epoch,
                source: a.source,
                ok: a.ok,
                awb: a.awb,
                message: a.message,
                createdAt: a.createdAt,
                shipmentState: a.shipmentState,
                orderStatus: a.orderStatus,
            })),
            pageInfo: pageInfo(r.page, args.perPage, r.total),
        };
    }
    async shipments(args) {
        const conds = [];
        if (args.state)
            conds.push(generated_1.Prisma.sql `state = ${args.state}`);
        if (args.from)
            conds.push(generated_1.Prisma.sql `created_at >= ${args.from}`);
        if (args.to)
            conds.push(generated_1.Prisma.sql `created_at < ${args.to}`);
        const q = args.search?.trim();
        if (q) {
            conds.push(generated_1.Prisma.sql `(awb = ${q} OR qs_reference = ${q} OR order_id = ${/^\d+$/.test(q) ? BigInt(q) : 0n})`);
        }
        const where = conds.length
            ? generated_1.Prisma.sql `WHERE ${generated_1.Prisma.join(conds, ' AND ')}`
            : generated_1.Prisma.empty;
        const [{ n }] = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT COUNT(*) AS n FROM qs_shipments ${where}`);
        const info = pageInfo(args.page, args.perPage, Number(n));
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT qs_shipments.*,
             (SELECT a.country_code FROM qs_accounts a WHERE a.id = qs_shipments.account_id) AS country_code
        FROM qs_shipments ${where}
       ORDER BY id DESC LIMIT ${args.perPage} OFFSET ${(info.page - 1) * args.perPage}`);
        return {
            items: rows.map((r) => ({
                id: String(r.id),
                orderId: String(r.order_id),
                epoch: Number(r.epoch),
                reference: r.qs_reference,
                countryCode: r.country_code ?? null,
                awb: r.awb ?? null,
                state: r.state,
                qsStatusCode: r.qs_status_code ?? null,
                qsSubstatus: r.qs_substatus ?? null,
                qsUpdatedOn: r.qs_updated_on ?? null,
                attempts: Number(r.attempts),
                lastError: r.last_error ?? null,
                moveError: r.move_error ?? null,
                orderMovedAt: r.order_moved_at ?? null,
                finalMovedAt: r.final_moved_at ?? null,
                pushedAt: r.pushed_at ?? null,
                lastPolledAt: r.last_polled_at ?? null,
                createdAt: r.created_at,
            })),
            pageInfo: info,
        };
    }
    async callLog(args) {
        const [{ n }] = await this.db.$queryRaw `
      SELECT COUNT(*) AS n FROM qs_call_log`;
        const info = pageInfo(args.page, args.perPage, Number(n));
        const rows = await this.db.$queryRaw `
      SELECT * FROM qs_call_log ORDER BY id DESC
       LIMIT ${args.perPage} OFFSET ${(info.page - 1) * args.perPage}`;
        return {
            items: rows.map((r) => ({
                id: String(r.id),
                endpoint: r.endpoint,
                orderId: r.order_id === null ? null : r.order_id.toString(),
                ok: Number(r.ok) === 1,
                qsCode: r.qs_code ?? null,
                durationMs: Number(r.duration_ms),
                request: r.request ?? null,
                response: r.response ?? null,
                error: r.error ?? null,
                createdAt: r.created_at,
            })),
            pageInfo: info,
        };
    }
    async quantities(accountId, skus) {
        const r = await this.gateway.bulkProductQuantity(accountId, [
            ...new Set(skus),
        ]);
        if (!r.ok)
            throw new Error(r.message);
        return r.data.map((q) => q.found
            ? {
                sku: q.sku,
                found: true,
                name: q.name,
                available: q.available,
                message: null,
            }
            : {
                sku: q.sku,
                found: false,
                name: null,
                available: null,
                message: q.message,
            });
    }
    async track(accountId, awbs) {
        const cfg = await this.settings.get();
        const r = await this.gateway.bulkTracking(accountId, [...new Set(awbs)]);
        if (!r.ok)
            throw new Error(r.message);
        return r.data.map((t) => {
            const m = (0, qs_status_1.mapQsStatus)(t.code, cfg.statusMap);
            return {
                ...t,
                orderStatus: m.status,
                hold: m.hold,
                recognised: m.recognised,
            };
        });
    }
    async renameProduct(accountId, sku, name) {
        const r = await this.gateway.updateProductName(accountId, sku, name);
        if (!r.ok)
            throw new Error(r.message);
        return r.data;
    }
    async sandboxOrder(input) {
        const reference = input.reference?.trim() || `sbx-${Date.now()}`;
        const skus = [...new Set(input.items.map((i) => i.sku))];
        if (!input.skipStockCheck) {
            const q = await this.gateway.bulkProductQuantity(input.accountId, skus);
            if (!q.ok) {
                return {
                    ok: false,
                    awb: null,
                    reference,
                    stockRefused: true,
                    message: `Stock check failed: ${q.message}`,
                };
            }
            const need = new Map();
            for (const i of input.items)
                need.set(i.sku, (need.get(i.sku) ?? 0) + i.pieces);
            const short = q.data
                .filter((x) => !x.found || x.available < (need.get(x.sku) ?? 0))
                .map((x) => x.found
                ? `${x.sku}: need ${need.get(x.sku)}, QS has ${x.available}`
                : `${x.sku}: not found at QS`);
            if (short.length) {
                return {
                    ok: false,
                    awb: null,
                    reference,
                    stockRefused: true,
                    message: `Refused by our stock pre-check — ${short.join('; ')}`,
                };
            }
        }
        const r = await this.gateway.createOrder(input.accountId, {
            reference,
            name: input.name,
            mobile: input.mobile,
            email: '',
            city: input.city,
            area: input.area?.trim() || input.city,
            latitude: '0.0',
            longitude: '0.0',
            short_address: '',
            address: input.address,
            payment_type: 'COD',
            cod_amount: input.codAmount,
            items: input.items.map((i) => ({
                sku: i.sku,
                pieces: i.pieces,
                weight: 1,
                price: i.price,
                product_image_url: '',
            })),
        }, null);
        if (r.ok) {
            return {
                ok: true,
                awb: r.data.awb,
                reference: r.data.reference,
                stockRefused: false,
                message: 'Created at QS.',
            };
        }
        const dupAwb = r.code === '22' && typeof r.extra.awb === 'string' ? r.extra.awb : null;
        return {
            ok: false,
            awb: dupAwb,
            reference,
            stockRefused: false,
            message: `${r.message}${r.code ? ` (code ${r.code})` : ''}`,
        };
    }
};
exports.QsAdminService = QsAdminService;
exports.QsAdminService = QsAdminService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        qs_gateway_service_1.QsGateway,
        qs_settings_service_1.QsSettingsService,
        qs_attempt_service_1.QsAttemptService])
], QsAdminService);
//# sourceMappingURL=qs-admin.service.js.map