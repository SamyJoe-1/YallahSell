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
var QsCronService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsCronService = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const qs_settings_service_1 = require("./qs-settings.service");
const qs_shipment_service_1 = require("./qs-shipment.service");
const qs_attempt_service_1 = require("./qs-attempt.service");
const qs_tracking_service_1 = require("./qs-tracking.service");
let QsCronService = class QsCronService {
    static { QsCronService_1 = this; }
    settings;
    shipments;
    cache;
    db;
    attempts;
    tracking;
    logger = new common_1.Logger(QsCronService_1.name);
    static TICK_MS = 5 * 60_000;
    static LOCK_KEY = 'qs:cron:lock';
    static LOCK_TTL_S = 20 * 60;
    timer;
    running = false;
    constructor(settings, shipments, cache, db, attempts, tracking) {
        this.settings = settings;
        this.shipments = shipments;
        this.cache = cache;
        this.db = db;
        this.attempts = attempts;
        this.tracking = tracking;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.tick(), QsCronService_1.TICK_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async tick() {
        try {
            const cfg = await this.settings.get();
            if (!cfg.enabled || !cfg.cronEnabled)
                return;
            const due = !cfg.lastCronAt ||
                Date.now() - cfg.lastCronAt.getTime() >= cfg.cronIntervalMin * 60_000;
            if (due)
                await this.runCycle('interval');
        }
        catch (e) {
            this.logger.error(`QS cron tick failed: ${e.message}`);
        }
    }
    async runCycle(reason) {
        if (this.running)
            return { ran: false, summary: 'A cycle is already running here.' };
        const cfg = await this.settings.get();
        if (!cfg.enabled)
            return { ran: false, summary: 'QS Integration is disabled.' };
        const got = await this.cache.setNx(QsCronService_1.LOCK_KEY, reason, QsCronService_1.LOCK_TTL_S);
        if (!got)
            return { ran: false, summary: 'Another instance holds the cycle lock.' };
        this.running = true;
        try {
            const rec = await this.shipments.reconcile();
            const caught = await this.shipments.catchUpWfd();
            const sync = await this.shipments.syncOpen();
            const hist = await this.tracking.syncOpen();
            const rec2 = await this.shipments.reconcile();
            await this.db.$executeRaw `
        DELETE FROM qs_call_log WHERE created_at < NOW() - INTERVAL 14 DAY LIMIT 5000`;
            await this.attempts.prune();
            const c = (o) => caught.filter((x) => x.outcome === o).length;
            const summary = `catch-up: ${c('pushed')} pushed, ${c('already')} already, ` +
                `${c('out_of_stock')} out-of-stock, ${c('failed') + c('invalid')} failed/invalid · ` +
                `sync: ${sync.checked} checked, ${sync.delivered} delivered, ` +
                `${sync.returned} returned, ${sync.cancelled} cancelled` +
                ` · history: ${hist.checked} checked, ${hist.added} new events` +
                (sync.error ? `, ERROR ${sync.error}` : '') +
                ` · repaired: ${rec.repushed + rec.moved + rec.finalised + rec2.moved + rec2.finalised}`;
            await this.settings.recordCron(`[${reason}] ${summary}`);
            this.logger.log(`QS cycle (${reason}): ${summary}`);
            return { ran: true, summary };
        }
        catch (e) {
            const msg = `cycle failed: ${e.message}`;
            this.logger.error(`QS ${msg}`);
            await this.settings
                .recordCron(`[${reason}] ${msg}`)
                .catch(() => undefined);
            return { ran: true, summary: msg };
        }
        finally {
            this.running = false;
            await this.cache.del(QsCronService_1.LOCK_KEY).catch(() => undefined);
        }
    }
};
exports.QsCronService = QsCronService;
exports.QsCronService = QsCronService = QsCronService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [qs_settings_service_1.QsSettingsService,
        qs_shipment_service_1.QsShipmentService,
        cache_service_1.CacheService,
        catalog_prisma_service_1.CatalogPrismaService,
        qs_attempt_service_1.QsAttemptService,
        qs_tracking_service_1.QsTrackingService])
], QsCronService);
//# sourceMappingURL=qs-cron.service.js.map