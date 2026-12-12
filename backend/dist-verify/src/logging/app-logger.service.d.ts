export interface LogMeta {
    section?: string;
    context?: Record<string, unknown>;
    ms?: number;
    error?: unknown;
}
export declare class AppLoggerService {
    private readonly console;
    error(code: string, message: string, meta?: LogMeta): void;
    warn(code: string, message: string, meta?: LogMeta): void;
    info(code: string, message: string, meta?: LogMeta): void;
    private emit;
}
