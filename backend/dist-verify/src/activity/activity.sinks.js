"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KafkaActivitySink = exports.ACTIVITY_TOPIC = exports.DirectActivitySink = void 0;
exports.ensureActivityTopic = ensureActivityTopic;
const common_1 = require("@nestjs/common");
const kafkajs_1 = require("kafkajs");
const activity_types_1 = require("./activity.types");
class DirectActivitySink {
    prisma;
    cache;
    name = 'direct';
    static logger = new common_1.Logger('DirectActivitySink');
    constructor(prisma, cache) {
        this.prisma = prisma;
        this.cache = cache;
    }
    healthy() {
        return true;
    }
    async deliver(batch) {
        if (batch.length === 0)
            return;
        const rows = batch
            .map(() => '(?,?,?,?,?,?,?,?,?,?,?,?)')
            .join(',');
        const params = [];
        for (const e of batch) {
            params.push(e.eventId, e.occurredAt, e.actorId, e.actorLabel, e.action, e.entityType, e.entityId, e.entityLabel, e.summary, e.diffJson, e.ip, e.requestId);
        }
        await this.prisma.$executeRawUnsafe(`INSERT INTO activity_log
         (event_id, occurred_at, actor_id, actor_label, action,
          entity_type, entity_id, entity_label, summary, diff_json, ip, request_id)
       VALUES ${rows}`, ...params);
        if (this.cache) {
            const keys = new Set();
            for (const e of batch) {
                if (e.entityId != null && activity_types_1.CACHED_FEED_ENTITY_TYPES.has(e.entityType)) {
                    keys.add((0, activity_types_1.entityFeedKey)(e.entityType, e.entityId));
                }
            }
            if (keys.size > 0)
                await this.cache.del(...keys).catch(() => undefined);
        }
        DirectActivitySink.logger.debug?.(`wrote ${batch.length} activity row(s)`);
    }
}
exports.DirectActivitySink = DirectActivitySink;
exports.ACTIVITY_TOPIC = 'activity.v1';
async function ensureActivityTopic(kafka) {
    const admin = kafka.admin();
    await admin.connect();
    try {
        const topics = await admin.listTopics();
        if (!topics.includes(exports.ACTIVITY_TOPIC)) {
            await admin.createTopics({
                topics: [
                    {
                        topic: exports.ACTIVITY_TOPIC,
                        numPartitions: 3,
                        replicationFactor: 1,
                    },
                ],
                waitForLeaders: true,
            });
        }
    }
    catch (e) {
        const msg = e.message ?? '';
        if (!/already exists/i.test(msg))
            throw e;
    }
    finally {
        await admin.disconnect();
    }
}
class KafkaActivitySink {
    brokers;
    name = 'kafka';
    static logger = new common_1.Logger('KafkaActivitySink');
    connected = false;
    producer = null;
    kafka = null;
    constructor(brokers) {
        this.brokers = brokers;
    }
    static partitionKey(e) {
        return `${e.entityType}:${e.entityId ?? '-'}`;
    }
    healthy() {
        return this.connected;
    }
    async connect() {
        if (!this.brokers)
            return;
        try {
            this.kafka = new kafkajs_1.Kafka({
                clientId: 'clickshare-activity',
                brokers: this.brokers.split(',').map((b) => b.trim()).filter(Boolean),
                retry: { retries: 3, initialRetryTime: 200, maxRetryTime: 2_000 },
                connectionTimeout: 3_000,
                requestTimeout: 10_000,
                logLevel: kafkajs_1.logLevel.ERROR,
            });
            await ensureActivityTopic(this.kafka);
            this.producer = this.kafka.producer({
                allowAutoTopicCreation: false,
                idempotent: false,
            });
            await this.producer.connect();
            this.producer.on('producer.disconnect', () => {
                this.connected = false;
                KafkaActivitySink.logger.error('Kafka producer disconnected — activity falling back to direct writes');
            });
            this.producer.on('producer.connect', () => {
                this.connected = true;
                KafkaActivitySink.logger.log('Kafka producer connected');
            });
            this.connected = true;
            KafkaActivitySink.logger.log(`activity producing to ${exports.ACTIVITY_TOPIC} on ${this.brokers}`);
        }
        catch (e) {
            this.connected = false;
            KafkaActivitySink.logger.error(`Kafka unavailable (${e.message}) — using direct sink`);
        }
    }
    async deliver(batch) {
        if (!this.producer || !this.connected) {
            throw new Error('Kafka sink is not connected — caller must fall back.');
        }
        await this.producer.send({
            topic: exports.ACTIVITY_TOPIC,
            acks: 1,
            compression: kafkajs_1.CompressionTypes.GZIP,
            messages: batch.map((e) => ({
                key: KafkaActivitySink.partitionKey(e),
                value: JSON.stringify(e),
                timestamp: String(e.occurredAt.getTime()),
            })),
        });
    }
    async close() {
        this.connected = false;
        await this.producer?.disconnect();
    }
}
exports.KafkaActivitySink = KafkaActivitySink;
//# sourceMappingURL=activity.sinks.js.map