export declare class PerfQueryModel {
    sql: string;
    ms: number;
}
export declare class PerfLogEntryModel {
    t: string;
    type: string;
    navId?: string;
    page?: string;
    userId?: string;
    op?: string;
    serverMs?: number;
    queryMs?: number;
    queries?: PerfQueryModel[];
    errorCode?: string;
    traceId?: string;
    navType?: string;
    durationMs?: number;
    ttfbMs?: number;
    fcpMs?: number;
    lcpMs?: number;
    domReadyMs?: number;
}
export declare class PerfLogPage {
    entries: PerfLogEntryModel[];
    total: number;
}
