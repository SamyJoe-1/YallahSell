export interface ProvisionResult {
    ok: boolean;
    error: string | null;
}
export declare class StoreDomainProvisioner {
    private readonly logger;
    private static readonly WAIT_MS;
    private static readonly POLL_MS;
    private get dir();
    get enabled(): boolean;
    provision(host: string): Promise<ProvisionResult>;
    deprovision(host: string): Promise<void>;
    private ask;
}
