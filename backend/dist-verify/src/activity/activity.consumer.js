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
var ActivityConsumerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ActivityConsumerService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const kafkajs_1 = require("kafkajs");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const activity_sinks_1 = require("./activity.sinks");
let ActivityConsumerService = class ActivityConsumerService {
    static { ActivityConsumerService_1 = this; }
    prisma;
    config;
    cache;
    static logger = new common_1.Logger(ActivityConsumerService_1.name);
    static GROUP = 'clickshare-activity-writer';
    static DEDUPE_TTL_SEC = 86_400;
    consumer = null;
    sink;
    written = 0;
    duplicates = 0;
    constructor(prisma, config, cache) {
        this.prisma = prisma;
        this.config = config;
        this.cache = cache;
        this.sink = new activity_sinks_1.DirectActivitySink(this.prisma, this.cache);
    }
    async onModuleInit() {
        const brokers = this.config.get('kafkaBrokers') ?? '';
        const enabled = (process.env.ACTIVITY_CONSUMER ?? '') === '1';
        if (!brokers || !enabled)
            return;
        try {
            const kafka = new kafkajs_1.Kafka({
                clientId: 'clickshare-activity-consumer',
                brokers: brokers.split(',').map((b) => b.trim()).filter(Boolean),
                logLevel: kafkajs_1.logLevel.ERROR,
            });
            await (0, activity_sinks_1.ensureActivityTopic)(kafka);
            this.consumer = kafka.consumer({
                groupId: ActivityConsumerService_1.GROUP,
                sessionTimeout: 30_000,
                heartbeatInterval: 3_000,
            });
            await this.consumer.connect();
            await this.consumer.subscribe({
                topic: activity_sinks_1.ACTIVITY_TOPIC,
                fromBeginning: true,
            });
            await this.consumer.run({
                eachBatchAutoResolve: false,
                eachBatch: async ({ batch, resolveOffset, heartbeat, isRunning, isStale, }) => {
                    if (!isRunning() || isStale())
                        return;
                    const events = [];
                    for (const m of batch.messages) {
                        if (!m.value)
                            continue;
                        try {
                            const e = JSON.parse(m.value.toString());
                            e.occurredAt = new Date(e.occurredAt);
                            events.push(e);
                        }
                        catch (err) {
                            ActivityConsumerService_1.logger.error(`skipping unparseable activity message at offset ${m.offset}: ${err.message}`);
                        }
                    }
                    const fresh = await this.dedupe(events);
                    if (fresh.length > 0) {
                        await this.sink.deliver(fresh);
                        this.written += fresh.length;
                    }
                    for (const m of batch.messages)
                        resolveOffset(m.offset);
                    await heartbeat();
                },
            });
            ActivityConsumerService_1.logger.log(`consuming ${activity_sinks_1.ACTIVITY_TOPIC} → activity_log (group ${ActivityConsumerService_1.GROUP})`);
        }
        catch (e) {
            ActivityConsumerService_1.logger.error(`activity consumer failed to start: ${e.message}`);
        }
    }
    async dedupe(events) {
        const out = [];
        for (const e of events) {
            try {
                const key = `activity:seen:${e.eventId}`;
                const claimed = await this.cache.setNx(key, '1', ActivityConsumerService_1.DEDUPE_TTL_SEC);
                if (claimed)
                    out.push(e);
                else
                    this.duplicates++;
            }
            catch {
                out.push(e);
            }
        }
        return out;
    }
    async onModuleDestroy() {
        await this.consumer?.disconnect();
    }
    stats() {
        return {
            written: this.written,
            duplicates: this.duplicates,
            running: this.consumer !== null,
        };
    }
};
exports.ActivityConsumerService = ActivityConsumerService;
exports.ActivityConsumerService = ActivityConsumerService = ActivityConsumerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        config_1.ConfigService,
        cache_service_1.CacheService])
], ActivityConsumerService);
//# sourceMappingURL=activity.consumer.js.map