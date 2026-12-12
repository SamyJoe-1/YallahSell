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
var NotificationsBus_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationsBus = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const node_crypto_1 = require("node:crypto");
const kafkajs_1 = require("kafkajs");
const notifications_types_1 = require("./notifications.types");
let NotificationsBus = class NotificationsBus {
    static { NotificationsBus_1 = this; }
    config;
    static logger = new common_1.Logger(NotificationsBus_1.name);
    static MAX_STREAM_MS = 30 * 60_000;
    static HEARTBEAT_MS = 25_000;
    static MAX_STREAMS_PER_USER = 5;
    subscribers = new Map();
    heartbeat = null;
    kafka = null;
    producer = null;
    consumer = null;
    connected = false;
    selfPublished = new Set();
    constructor(config) {
        this.config = config;
    }
    async onModuleInit() {
        this.heartbeat = setInterval(() => this.tick(), NotificationsBus_1.HEARTBEAT_MS);
        this.heartbeat.unref();
        const brokers = this.config.get('kafkaBrokers') ?? '';
        if (!brokers) {
            NotificationsBus_1.logger.log('no KAFKA_BROKERS — notifications deliver in-process only (single instance)');
            return;
        }
        await this.connectKafka(brokers);
    }
    async onModuleDestroy() {
        if (this.heartbeat)
            clearInterval(this.heartbeat);
        for (const set of this.subscribers.values()) {
            for (const s of set)
                s.close();
        }
        this.subscribers.clear();
        await this.consumer?.disconnect().catch(() => undefined);
        await this.producer?.disconnect().catch(() => undefined);
    }
    async connectKafka(brokers) {
        try {
            this.kafka = new kafkajs_1.Kafka({
                clientId: 'clickshare-notifications',
                brokers: brokers
                    .split(',')
                    .map((b) => b.trim())
                    .filter(Boolean),
                retry: { retries: 3, initialRetryTime: 200, maxRetryTime: 2_000 },
                connectionTimeout: 3_000,
                requestTimeout: 10_000,
                logLevel: kafkajs_1.logLevel.ERROR,
            });
            await this.ensureTopic();
            this.producer = this.kafka.producer({ allowAutoTopicCreation: false });
            await this.producer.connect();
            this.consumer = this.kafka.consumer({
                groupId: `clickshare-notif-${(0, node_crypto_1.randomUUID)()}`,
                allowAutoTopicCreation: false,
            });
            await this.consumer.connect();
            await this.consumer.subscribe({
                topic: notifications_types_1.NOTIFICATIONS_TOPIC,
                fromBeginning: false,
            });
            await this.consumer.run({
                eachMessage: ({ message }) => {
                    if (!message.value)
                        return Promise.resolve();
                    try {
                        const staged = JSON.parse(message.value.toString());
                        if (this.selfPublished.delete(staged.eventId)) {
                            return Promise.resolve();
                        }
                        this.deliverLocal(staged);
                    }
                    catch (e) {
                        NotificationsBus_1.logger.error(`undeliverable notification message: ${e.message}`);
                    }
                    return Promise.resolve();
                },
            });
            this.producer.on('producer.disconnect', () => {
                this.connected = false;
                NotificationsBus_1.logger.error('Kafka producer disconnected — live notifications are local-only until it returns');
            });
            this.producer.on('producer.connect', () => {
                this.connected = true;
            });
            this.connected = true;
            NotificationsBus_1.logger.log(`notifications broadcasting on ${notifications_types_1.NOTIFICATIONS_TOPIC} via ${brokers}`);
        }
        catch (e) {
            this.connected = false;
            NotificationsBus_1.logger.error(`Kafka unavailable (${e.message}) — live notifications are local-only`);
        }
    }
    async ensureTopic() {
        if (!this.kafka)
            return;
        const admin = this.kafka.admin();
        await admin.connect();
        try {
            const topics = await admin.listTopics();
            if (!topics.includes(notifications_types_1.NOTIFICATIONS_TOPIC)) {
                await admin.createTopics({
                    topics: [
                        {
                            topic: notifications_types_1.NOTIFICATIONS_TOPIC,
                            numPartitions: 3,
                            replicationFactor: 1,
                            configEntries: [
                                { name: 'retention.ms', value: String(6 * 3600 * 1000) },
                            ],
                        },
                    ],
                    waitForLeaders: true,
                });
            }
        }
        catch (e) {
            if (!/already exists/i.test(e.message ?? ''))
                throw e;
        }
        finally {
            await admin.disconnect();
        }
    }
    broadcast(staged) {
        this.deliverLocal(staged);
        if (!this.producer || !this.connected)
            return;
        this.selfPublished.add(staged.eventId);
        if (this.selfPublished.size > 10_000) {
            const it = this.selfPublished.values();
            for (let i = 0; i < 5_000; i++) {
                const n = it.next();
                if (n.done)
                    break;
                this.selfPublished.delete(n.value);
            }
        }
        void this.producer
            .send({
            topic: notifications_types_1.NOTIFICATIONS_TOPIC,
            acks: 1,
            compression: kafkajs_1.CompressionTypes.GZIP,
            messages: [
                {
                    key: `${staged.entityType}:${staged.entityId ?? '-'}`,
                    value: JSON.stringify(staged),
                },
            ],
        })
            .catch((e) => {
            this.selfPublished.delete(staged.eventId);
            NotificationsBus_1.logger.error(`notification publish failed (row is durable, live push lost): ${e.message}`);
        });
    }
    deliverLocal(staged) {
        if (this.subscribers.size === 0)
            return;
        const targeted = new Set(staged.targets);
        for (const [userId, set] of this.subscribers) {
            for (const sub of set) {
                if (sub.muted.has(staged.type))
                    continue;
                const addressed = targeted.has(userId);
                const byPermission = staged.audienceKey !== null &&
                    sub.audienceKeys.has(staged.audienceKey) &&
                    (staged.audienceOwnerId === null ||
                        staged.audienceOwnerId === userId);
                if (!addressed && !byPermission)
                    continue;
                try {
                    sub.send('notification', staged);
                }
                catch {
                    this.drop(sub);
                }
            }
        }
    }
    subscribe(sub) {
        const key = sub.userId.toString();
        let set = this.subscribers.get(key);
        if (!set) {
            set = new Set();
            this.subscribers.set(key, set);
        }
        if (set.size >= NotificationsBus_1.MAX_STREAMS_PER_USER) {
            const oldest = [...set].sort((a, b) => a.openedAt - b.openedAt)[0];
            if (oldest) {
                oldest.close();
                set.delete(oldest);
            }
        }
        set.add(sub);
        return () => this.drop(sub);
    }
    drop(sub) {
        const key = sub.userId.toString();
        const set = this.subscribers.get(key);
        if (!set)
            return;
        set.delete(sub);
        if (set.size === 0)
            this.subscribers.delete(key);
    }
    tick() {
        const now = Date.now();
        for (const set of [...this.subscribers.values()]) {
            for (const sub of [...set]) {
                if (now - sub.openedAt > NotificationsBus_1.MAX_STREAM_MS) {
                    sub.close();
                    this.drop(sub);
                    continue;
                }
                try {
                    sub.send('ping', { t: now });
                }
                catch {
                    this.drop(sub);
                }
            }
        }
    }
    stats() {
        let streams = 0;
        for (const set of this.subscribers.values())
            streams += set.size;
        return { streams, users: this.subscribers.size, kafka: this.connected };
    }
    static audienceKeyVocabulary() {
        const keys = new Set();
        for (const t of Object.keys(notifications_types_1.AUDIENCE)) {
            const p = notifications_types_1.AUDIENCE[t].permission;
            if (p)
                keys.add(p);
        }
        return [...keys];
    }
};
exports.NotificationsBus = NotificationsBus;
exports.NotificationsBus = NotificationsBus = NotificationsBus_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], NotificationsBus);
//# sourceMappingURL=notifications.bus.js.map