export declare class RecordPageViewInput {
    navId: string;
    page: string;
    navType: 'full' | 'spa';
    durationMs: number;
    ttfbMs?: number;
    fcpMs?: number;
    lcpMs?: number;
    domReadyMs?: number;
}
export declare class PerfLogFilterInput {
    day: string;
    hour?: number;
    type?: 'operation' | 'pageview';
    route?: string;
    navId?: string;
    minMs?: number;
    offset?: number;
    limit?: number;
}
