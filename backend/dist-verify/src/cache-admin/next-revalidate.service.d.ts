import { ConfigService } from '@nestjs/config';
export interface RevalidateOutcome {
    attempted: boolean;
    ok: boolean;
    tags: string[];
    detail: string;
}
export declare class NextRevalidateService {
    private readonly config;
    private readonly logger;
    private static readonly TIMEOUT_MS;
    constructor(config: ConfigService);
    get configured(): boolean;
    revalidate(tags: string[]): Promise<RevalidateOutcome>;
}
