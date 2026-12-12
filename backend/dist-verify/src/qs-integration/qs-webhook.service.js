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
var QsWebhookService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsWebhookService = exports.QS_WEBHOOK_HEADER = void 0;
exports.extractReference = extractReference;
exports.referenceKeys = referenceKeys;
exports.extractEvent = extractEvent;
exports.extractAwb = extractAwb;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const qs_settings_service_1 = require("./qs-settings.service");
const qs_shipment_service_1 = require("./qs-shipment.service");
const qs_tracking_service_1 = require("./qs-tracking.service");
const orders_service_1 = require("../orders/orders.service");
const order_prefix_1 = require("../orders/order-prefix");
exports.QS_WEBHOOK_HEADER = 'x-webhook-token';
const sha256 = (s) => (0, node_crypto_1.createHash)('sha256').update(s).digest('hex');
const AWB_PATHS = [
    ['trackingNumber'],
    ['awb'],
    ['waybill'],
    ['tracking_number'],
    ['params', 'orders', 'awb'],
    ['params', 'awb'],
    ['data', 'awb'],
    ['data', 'waybill'],
    ['data', 'tracking_number'],
    ['order', 'awb'],
    ['shipment', 'awb'],
];
const AWB_SHAPE = /^QS\d{6,}$/i;
function extractReference(body) {
    const v = body && typeof body === 'object'
        ? body.referenceNumber
        : undefined;
    return typeof v === 'string' && v.trim() ? v.trim().slice(0, 64) : null;
}
function referenceKeys(reference) {
    if (!reference)
        return [null, null];
    const decorated = (0, order_prefix_1.splitDecoratedId)(reference);
    if (decorated)
        return [reference, String(decorated.id)];
    return [reference, reference];
}
function extractEvent(body) {
    if (!body || typeof body !== 'object')
        return '';
    const b = body;
    return [b.eventCode, b.statusDetails, b.eventDate]
        .filter((x) => typeof x === 'string' && x)
        .join(' · ')
        .slice(0, 200);
}
function extractAwb(body) {
    const get = (o, path) => path.reduce((cur, k) => cur && typeof cur === 'object'
        ? cur[k]
        : undefined, o);
    for (const p of AWB_PATHS) {
        const v = get(body, p);
        if (typeof v === 'string' && v.trim())
            return v.trim().slice(0, 40);
    }
    const seen = new Set();
    const scan = (o, depth) => {
        if (depth > 5 || !o || typeof o !== 'object' || seen.has(o))
            return null;
        seen.add(o);
        for (const v of Object.values(o)) {
            if (typeof v === 'string' && AWB_SHAPE.test(v.trim()))
                return v.trim();
            const hit = scan(v, depth + 1);
            if (hit)
                return hit;
        }
        return null;
    };
    return scan(body, 0);
}
let QsWebhookService = QsWebhookService_1 = class QsWebhookService {
    db;
    settings;
    tracking;
    shipments;
    orders;
    logger = new common_1.Logger(QsWebhookService_1.name);
    constructor(db, settings, tracking, shipments, orders) {
        this.db = db;
        this.settings = settings;
        this.tracking = tracking;
        this.shipments = shipments;
        this.orders = orders;
    }
    async rotateToken(actorId) {
        const token = (0, node_crypto_1.randomBytes)(32).toString('hex');
        await this.db.$executeRaw `
      UPDATE qs_settings SET webhook_token_hash = ${sha256(token)},
             updated_by = ${actorId} WHERE id = 1`;
        return token;
    }
    async hasToken() {
        const [r] = await this.db.$queryRaw `
      SELECT webhook_token_hash AS h FROM qs_settings WHERE id = 1`;
        return !!r?.h;
    }
    async verify(token) {
        token = token?.trim();
        if (!token || token.length < 20 || token.length > 200)
            return false;
        const [r] = await this.db.$queryRaw `
      SELECT webhook_token_hash AS h FROM qs_settings WHERE id = 1`;
        if (!r?.h)
            return false;
        const a = Buffer.from(sha256(token), 'hex');
        const b = Buffer.from(r.h, 'hex');
        return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
    }
    async logCall(summary, body, ok, error) {
        try {
            await this.db.$executeRaw `
        INSERT INTO qs_call_log (endpoint, http_status, ok, duration_ms, request, response, error)
        VALUES ('webhook', 200, ${ok ? 1 : 0}, 0, ${summary.slice(0, 2000)},
                ${body.slice(0, 4000)}, ${error ? error.slice(0, 500) : null})`;
        }
        catch (e) {
            this.logger.warn(`qs_call_log webhook write failed: ${e.message}`);
        }
    }
    async knows(awb, reference) {
        const [ref, bare] = referenceKeys(reference);
        const [r] = await this.db.$queryRaw `
      SELECT COUNT(*) AS n FROM qs_shipments
       WHERE awb = ${awb}
          OR (${ref} IS NOT NULL AND qs_reference IN (${ref}, ${bare}) AND awb IS NULL)`;
        return Number(r?.n ?? 0) > 0;
    }
    async handle(awb, reference = null) {
        try {
            let [s] = await this.db.$queryRaw `
        SELECT id, state FROM qs_shipments WHERE awb = ${awb}
         ORDER BY id DESC LIMIT 1`;
            if (!s && reference) {
                const [ref, bare] = referenceKeys(reference);
                [s] = await this.db.$queryRaw `
          SELECT id, state FROM qs_shipments
           WHERE qs_reference IN (${ref}, ${bare}) AND awb IS NULL LIMIT 1`;
                if (s) {
                    await this.db.$executeRaw `
            UPDATE qs_shipments SET awb = ${awb} WHERE id = ${s.id} AND awb IS NULL`;
                    const [o] = await this.db.$queryRaw `
            SELECT order_id FROM qs_shipments WHERE id = ${s.id}`;
                    if (o)
                        await this.orders.invalidateQs(BigInt(o.order_id));
                }
            }
            if (!s) {
                this.logger.warn(`QS webhook: AWB ${awb} is not one of ours — ignored.`);
                return;
            }
            const h = await this.tracking.pullHistory(s.id);
            if (!h)
                return;
            if (s.state !== 'pushed')
                return;
            const cfg = await this.settings.get();
            await this.shipments.applyStatus(s.id, {
                code: h.currentCode,
                substatus: h.currentSubstatus,
                updatedOn: h.updatedAt,
            }, cfg);
        }
        catch (e) {
            this.logger.error(`QS webhook ${awb} failed: ${e.message}`);
        }
    }
};
exports.QsWebhookService = QsWebhookService;
exports.QsWebhookService = QsWebhookService = QsWebhookService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        qs_settings_service_1.QsSettingsService,
        qs_tracking_service_1.QsTrackingService,
        qs_shipment_service_1.QsShipmentService,
        orders_service_1.OrdersService])
], QsWebhookService);
//# sourceMappingURL=qs-webhook.service.js.map