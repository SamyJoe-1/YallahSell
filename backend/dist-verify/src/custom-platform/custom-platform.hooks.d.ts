import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CustomPlatformService, type HttpMethod, type SendResult } from './custom-platform.service';
export interface HookBody {
    reference: string;
    ext_reference: string | null;
    status_from: string;
    status_to: string;
}
export interface Hook {
    platformId: number;
    marketerId: string;
    method: HttpMethod;
    path: string;
    url: string;
    enabled: boolean;
    tested: boolean;
    testedAt: Date | null;
    pending: number;
    dead: number;
    sample: HookBody;
}
export interface Delivery {
    id: number;
    orderId: string;
    statusFrom: string;
    status: string;
    state: 'pending' | 'done' | 'dead';
    attempts: number;
    httpStatus: number | null;
    error: string | null;
    payloadJson: string | null;
    createdAt: Date;
}
export declare const SAMPLE_BODY: HookBody;
export declare function buildHookBody(o: {
    orderId: string;
    extReference: string | null;
    from: string;
    to: string;
}): HookBody;
export declare class CustomPlatformHooks implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly platforms;
    private readonly logger;
    private static readonly TICK_MS;
    private timer?;
    private running;
    constructor(db: CatalogPrismaService, platforms: CustomPlatformService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    private row;
    private currentHash;
    get(platformId: number): Promise<Hook>;
    save(platformId: number, input: {
        method: HttpMethod;
        path: string;
    }): Promise<Hook>;
    test(platformId: number): Promise<{
        hook: Hook;
        result: SendResult;
        sent: HookBody;
    }>;
    setEnabled(platformId: number, enabled: boolean): Promise<Hook>;
    deliveries(platformId: number, limit?: number): Promise<Delivery[]>;
    private tick;
    private discover;
    private deliver;
}
