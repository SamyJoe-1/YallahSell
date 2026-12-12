export type ReportGrain = 'day' | 'week' | 'month' | 'year';
export interface ReportWindow {
    from: Date;
    to: Date;
}
export interface ReportBucketKey {
    key: string;
    label: string;
}
export declare function parseWindowBound(s: string, endOfDay?: boolean): Date;
export declare function windowDays(w: ReportWindow): number;
export declare function grainFor(w: ReportWindow): ReportGrain;
export declare function previousWindow(w: ReportWindow): ReportWindow;
export declare function grainSql(grain: ReportGrain): {
    format: string;
};
export declare function bucketGrid(w: ReportWindow, grain: ReportGrain): ReportBucketKey[];
