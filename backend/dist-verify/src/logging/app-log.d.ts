export type LogLevel = 'error' | 'warn' | 'info';
export declare const LOG_LEVELS: readonly LogLevel[];
export interface AppLogEntry {
    t: string;
    level: LogLevel;
    section: string;
    code: string;
    message: string;
    traceId?: string;
    op?: string;
    route?: string;
    userId?: string;
    ms?: number;
    origin: 'server' | 'client';
    context?: Record<string, unknown>;
    stack?: string[];
}
export declare function redact(value: unknown, depth?: number): unknown;
export declare const appLog: {
    write(entry: AppLogEntry): void;
    flushNow(): Promise<void>;
    listSections(): Promise<string[]>;
    listDays(section?: string): Promise<string[]>;
    listHours(day: string, section?: string): Promise<string[]>;
    readEntries(options: {
        day: string;
        hour?: string;
        sections?: string[];
        levels?: LogLevel[];
        search?: string;
        traceId?: string;
        code?: string;
        offset: number;
        limit: number;
    }): Promise<{
        entries: AppLogEntry[];
        total: number;
    }>;
    sizes(): Promise<Array<{
        section: string;
        bytes: number;
        files: number;
    }>>;
    purge(opts?: {
        section?: string;
        day?: string;
    }): Promise<number>;
};
