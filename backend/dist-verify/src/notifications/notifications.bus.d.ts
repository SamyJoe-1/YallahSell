import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type StagedNotification } from './notifications.types';
export interface Subscriber {
    readonly id: string;
    readonly userId: bigint;
    readonly audienceKeys: ReadonlySet<string>;
    readonly muted: ReadonlySet<string>;
    readonly send: (event: string, payload: unknown) => void;
    readonly close: () => void;
    readonly openedAt: number;
}
export declare class NotificationsBus implements OnModuleInit, OnModuleDestroy {
    private readonly config;
    private static readonly logger;
    private static readonly MAX_STREAM_MS;
    private static readonly HEARTBEAT_MS;
    private static readonly MAX_STREAMS_PER_USER;
    private readonly subscribers;
    private heartbeat;
    private kafka;
    private producer;
    private consumer;
    private connected;
    private readonly selfPublished;
    constructor(config: ConfigService);
    onModuleInit(): Promise<void>;
    onModuleDestroy(): Promise<void>;
    private connectKafka;
    private ensureTopic;
    broadcast(staged: StagedNotification): void;
    private deliverLocal;
    subscribe(sub: Subscriber): () => void;
    private drop;
    private tick;
    stats(): {
        streams: number;
        users: number;
        kafka: boolean;
    };
    static audienceKeyVocabulary(): string[];
}
