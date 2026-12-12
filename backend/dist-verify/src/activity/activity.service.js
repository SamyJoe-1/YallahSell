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
var ActivityService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ActivityService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const node_crypto_1 = require("node:crypto");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const app_log_1 = require("../logging/app-log");
const activity_sinks_1 = require("./activity.sinks");
const activity_types_1 = require("./activity.types");
let ActivityService = class ActivityService {
    static { ActivityService_1 = this; }
    prisma;
    config;
    cache;
    static logger = new common_1.Logger(ActivityService_1.name);
    static MAX_BUFFER = 10_000;
    static BATCH_SIZE = 500;
    static FLUSH_MS = 1_000;
    buffer = [];
    timer = null;
    flushing = false;
    dropped = 0;
    lastDropWarn = 0;
    sinks = [];
    direct;
    constructor(prisma, config, cache) {
        this.prisma = prisma;
        this.config = config;
        this.cache = cache;
    }
    async onModuleInit() {
        const direct = new activity_sinks_1.DirectActivitySink(this.prisma, this.cache);
        this.direct = direct;
        const brokers = this.config.get('kafkaBrokers') ?? '';
        if (brokers) {
            const kafka = new activity_sinks_1.KafkaActivitySink(brokers);
            await kafka.connect();
            this.sinks = [kafka, direct];
        }
        else {
            this.sinks = [direct];
        }
        this.timer = setInterval(() => void this.flush(), ActivityService_1.FLUSH_MS);
        this.timer.unref();
        ActivityService_1.logger.log(`activity sinks: ${this.sinks.map((s) => s.name).join(' → ')}`);
    }
    async onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
        await this.flush();
        for (const s of this.sinks)
            await s.close?.();
    }
    record(input, ctx) {
        try {
            const event = {
                eventId: (0, node_crypto_1.randomUUID)(),
                occurredAt: new Date(),
                actorId: input.actorId ?? null,
                actorLabel: input.actorLabel ?? null,
                action: input.action,
                entityType: input.entityType,
                entityId: input.entityId == null ? null : String(input.entityId),
                entityLabel: input.entityLabel ?? null,
                summary: input.summary ?? null,
                diffJson: (0, activity_types_1.truncateDiff)(input.diff),
                ip: ctx?.ip ?? null,
                requestId: ctx?.requestId ?? null,
            };
            if (this.buffer.length >= ActivityService_1.MAX_BUFFER) {
                this.drop(event);
                return;
            }
            this.buffer.push(event);
            if (this.buffer.length >= ActivityService_1.BATCH_SIZE)
                void this.flush();
        }
        catch (e) {
            ActivityService_1.logger.error(`activity record failed (swallowed): ${e.message}`);
        }
    }
    drop(event) {
        this.dropped++;
        try {
            app_log_1.appLog.write({
                t: new Date().toISOString(),
                level: 'error',
                section: 'activity',
                origin: 'server',
                code: 'ACTIVITY_SPILLED',
                message: `activity event spilled: ${JSON.stringify(event)}`,
                traceId: event.requestId ?? undefined,
            });
        }
        catch {
        }
        const now = Date.now();
        if (now - this.lastDropWarn > 10_000) {
            this.lastDropWarn = now;
            ActivityService_1.logger.error(`activity buffer saturated — ${this.dropped} event(s) spilled. ` +
                'The sink is not keeping up; check broker/database health.');
        }
    }
    async flush() {
        if (this.flushing || this.buffer.length === 0)
            return;
        this.flushing = true;
        const batch = this.buffer;
        this.buffer = [];
        try {
            for (const sink of this.sinks) {
                if (!sink.healthy())
                    continue;
                try {
                    await sink.deliver(batch);
                    return;
                }
                catch (e) {
                    ActivityService_1.logger.error(`activity sink "${sink.name}" failed, trying next: ${e.message}`);
                }
            }
            ActivityService_1.logger.error(`no activity sink accepted ${batch.length} event(s) — spilling to disk`);
            for (const e of batch)
                this.drop(e);
        }
        finally {
            this.flushing = false;
        }
    }
    async flushNow() {
        await this.flush();
    }
    async recordCritical(input, ctx) {
        const event = {
            eventId: (0, node_crypto_1.randomUUID)(),
            occurredAt: new Date(),
            actorId: input.actorId ?? null,
            actorLabel: input.actorLabel ?? null,
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId == null ? null : String(input.entityId),
            entityLabel: input.entityLabel ?? null,
            summary: input.summary ?? null,
            diffJson: (0, activity_types_1.truncateDiff)(input.diff),
            ip: ctx?.ip ?? null,
            requestId: ctx?.requestId ?? null,
        };
        try {
            await this.direct.deliver([event]);
        }
        catch (e) {
            this.drop(event);
            ActivityService_1.logger.error(`CRITICAL activity write failed for action "${input.action}" — spilled to disk: ${e.message}`);
        }
    }
    stats() {
        return {
            buffered: this.buffer.length,
            dropped: this.dropped,
            sinks: this.sinks.map((s) => `${s.name}${s.healthy() ? '' : ' (down)'}`),
        };
    }
};
exports.ActivityService = ActivityService;
exports.ActivityService = ActivityService = ActivityService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        config_1.ConfigService,
        cache_service_1.CacheService])
], ActivityService);
//# sourceMappingURL=activity.service.js.map