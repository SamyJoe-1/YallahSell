export declare class AppLogFilterInput {
    day: string;
    hour?: number;
    sections?: string[];
    levels?: string[];
    search?: string;
    traceId?: string;
    code?: string;
    offset?: number;
    limit?: number;
}
export declare class ClearAppLogsInput {
    section?: string;
    day?: string;
    resetStats?: boolean;
}
export declare class RecordClientErrorInput {
    code: string;
    message: string;
    route?: string;
    source?: string;
    traceId?: string;
    stack?: string[];
    level?: string;
}
