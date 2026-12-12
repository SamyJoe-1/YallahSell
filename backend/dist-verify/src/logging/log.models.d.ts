export declare class LogSectionModel {
    id: string;
    label: string;
    description: string;
    bytes: number;
    files: number;
}
export declare class AppLogEntryModel {
    t: string;
    level: string;
    section: string;
    code: string;
    message: string;
    origin: string;
    traceId?: string;
    op?: string;
    route?: string;
    userId?: string;
    ms?: number;
    contextJson?: string;
    stack?: string[];
}
export declare class AppLogPage {
    entries: AppLogEntryModel[];
    total: number;
}
export declare class LogStatRow {
    key: string;
    ok: number;
    err: number;
    errorRate: number;
}
export declare class LogSectionCount {
    section: string;
    errors: number;
    warnings: number;
    infos: number;
}
export declare class LogStatsModel {
    available: boolean;
    day: string;
    total: LogStatRow;
    sections: LogStatRow[];
    operations: LogStatRow[];
    routes: LogStatRow[];
    errors: number;
    warnings: number;
    infos: number;
    sectionCounts: LogSectionCount[];
}
