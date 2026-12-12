import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { LightfunnelsService } from './lightfunnels.service';
export declare class LightfunnelsController {
    private readonly lightfunnels;
    private readonly config;
    private static readonly logger;
    constructor(lightfunnels: LightfunnelsService, config: ConfigService);
    install(res: Response): void;
    callback(res: Response, code?: string, error?: string): Promise<void>;
}
