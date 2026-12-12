import { Kafka } from 'kafkajs';
import type { PrismaService } from '../prisma/prisma.service';
import type { CacheService } from '../cache/cache.service';
import { type ActivityEvent, type ActivitySink } from './activity.types';
export declare class DirectActivitySink implements ActivitySink {
    private readonly prisma;
    private readonly cache?;
    readonly name = "direct";
    private static readonly logger;
    constructor(prisma: PrismaService, cache?: CacheService | undefined);
    healthy(): boolean;
    deliver(batch: ActivityEvent[]): Promise<void>;
}
export declare const ACTIVITY_TOPIC = "activity.v1";
export declare function ensureActivityTopic(kafka: Kafka): Promise<void>;
export declare class KafkaActivitySink implements ActivitySink {
    private readonly brokers;
    readonly name = "kafka";
    private static readonly logger;
    private connected;
    private producer;
    private kafka;
    constructor(brokers: string);
    static partitionKey(e: ActivityEvent): string;
    healthy(): boolean;
    connect(): Promise<void>;
    deliver(batch: ActivityEvent[]): Promise<void>;
    close(): Promise<void>;
}
