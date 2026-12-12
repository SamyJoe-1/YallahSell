import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { GoogleOAuthService } from './google-oauth.service';
export declare class GoogleOAuthController {
    private readonly oauth;
    private readonly config;
    private static readonly logger;
    constructor(oauth: GoogleOAuthService, config: ConfigService);
    callback(res: Response, code?: string, state?: string, error?: string): Promise<void>;
}
