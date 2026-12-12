import type { NextFunction, Request, Response } from 'express';
import { CacheService } from '../cache/cache.service';
export declare const deadKey: (secretHash: string) => string;
export declare class WebhookShield {
    private readonly cache;
    private static readonly logger;
    static readonly IP_LIMIT_PER_MIN = 1200;
    static readonly STRIKE_LIMIT = 300;
    static readonly STRIKE_WINDOW_SEC = 600;
    static readonly BAN_SEC = 1800;
    static readonly UNKNOWN_TOKEN_TTL_SEC = 600;
    static readonly PAUSED_OR_ROTATED_TTL_SEC: number;
    onFlood?: (tokenHash: string) => Promise<void>;
    static readonly TOKEN_LIMIT_PER_MIN = 1000;
    static readonly FLOOD_MINUTES_TO_BLOCK = 3;
    constructor(cache: CacheService);
    static tokenHash(token: string): string;
    readonly middleware: (req: Request, res: Response, next: NextFunction) => Promise<void>;
    strike(ip: string): Promise<void>;
    markDead(secretHash: string, outcome: 'rejected' | 'ignored' | 'blocked', ttlSec: number): Promise<void>;
    clearDead(secretHash: string | null | undefined): Promise<void>;
}
