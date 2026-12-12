import { ConfigService } from '@nestjs/config';
import { LegacyLinkService } from './legacy-link.service';
export declare class LegacyLinkController {
    private readonly legacyLink;
    private readonly config;
    constructor(legacyLink: LegacyLinkService, config: ConfigService);
    private assertSecret;
    verify(secret: string | undefined, token: string | undefined): Promise<import("./legacy-link.service").LegacyLinkPayload>;
}
