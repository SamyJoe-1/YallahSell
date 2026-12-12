import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { ShopifyAppService } from './shopify-app.service';
export declare class ShopifyAppController {
    private readonly shopify;
    private readonly config;
    private static readonly logger;
    constructor(shopify: ShopifyAppService, config: ConfigService);
    private origin;
    install(res: Response, shop?: string): Promise<void>;
    callback(req: Request, res: Response): Promise<void>;
    compliance(req: Request, res: Response): Promise<void>;
}
