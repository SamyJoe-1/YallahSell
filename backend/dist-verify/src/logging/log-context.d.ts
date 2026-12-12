export interface LogRequestContext {
    traceId: string;
    op?: string;
    route?: string;
    tz?: string;
    userId?: string;
    section?: string;
}
export declare const logContext: {
    run<T>(seed: Partial<LogRequestContext>, fn: () => T): T;
    get(): LogRequestContext | undefined;
    traceId(): string;
    set(patch: Partial<LogRequestContext>): void;
};
