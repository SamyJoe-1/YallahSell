export interface CfHostname {
    id: string;
    hostname: string;
    status: string;
    ssl?: {
        status?: string;
        validation_errors?: Array<{
            message?: string;
        }>;
    };
    verification_errors?: string[];
}
export declare class CloudflareError extends Error {
    readonly httpStatus?: number | undefined;
    readonly cfCodes: number[];
    constructor(message: string, httpStatus?: number | undefined, cfCodes?: number[]);
}
export declare class StoreDomainCloudflare {
    private readonly logger;
    private readonly token;
    private readonly zone;
    private static readonly TIMEOUT_MS;
    get enabled(): boolean;
    create(hostname: string): Promise<CfHostname>;
    get(id: string): Promise<CfHostname | null>;
    find(hostname: string): Promise<CfHostname | null>;
    remove(id: string): Promise<void>;
    private call;
}
