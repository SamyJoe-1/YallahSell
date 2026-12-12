import type { Request } from 'express';
import { CacheService } from '../cache/cache.service';
import { QsTrackingService } from './qs-tracking.service';
export declare class QsPublicTrackController {
    private readonly tracking;
    private readonly cache;
    private readonly logger;
    constructor(tracking: QsTrackingService, cache: CacheService);
    get(awbRaw: unknown, req: Request): Promise<{
        error: string;
    } | {
        awb: string;
        events: unknown[];
    }>;
}
