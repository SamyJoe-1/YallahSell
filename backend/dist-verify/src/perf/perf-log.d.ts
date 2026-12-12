export interface PerfQueryRecord {
    sql: string;
    ms: number;
}
export interface PerfOperationEntry {
    t: string;
    type: 'operation';
    navId?: string;
    page?: string;
    op: string;
    serverMs: number;
    queryMs: number;
    queries: PerfQueryRecord[];
    errorCode?: string;
    traceId?: string;
    userId?: string;
}
export interface PerfPageViewEntry {
    t: string;
    type: 'pageview';
    navId: string;
    page: string;
    navType: 'full' | 'spa';
    durationMs: number;
    ttfbMs?: number;
    fcpMs?: number;
    lcpMs?: number;
    domReadyMs?: number;
    userId?: string;
}
export type PerfEntry = PerfOperationEntry | PerfPageViewEntry;
export declare const perfContext: {
    run(fn: () => void): void;
    recordQuery(sql: string, ms: number): void;
    takeQueries(): PerfQueryRecord[];
};
export declare const perfLog: {
    write(entry: PerfEntry): void;
    flushNow(): Promise<void>;
    purgeAll(): Promise<number>;
    listDays(): Promise<string[]>;
    listHours(day: string): Promise<string[]>;
    readEntries(options: {
        day: string;
        hour?: string;
        type?: "operation" | "pageview";
        route?: string;
        navId?: string;
        minMs?: number;
        offset: number;
        limit: number;
    }): Promise<{
        entries: PerfEntry[];
        total: number;
    }>;
};
