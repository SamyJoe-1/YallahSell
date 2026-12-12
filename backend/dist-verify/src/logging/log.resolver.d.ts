import type { Request } from 'express';
import { AppLogFilterInput, ClearAppLogsInput, RecordClientErrorInput } from './dto/log.inputs';
import { AppLogPage, LogSectionModel, LogStatsModel } from './log.models';
import { LogService } from './log.service';
export declare class LogResolver {
    private readonly logs;
    constructor(logs: LogService);
    recordClientError(input: RecordClientErrorInput, ctx: {
        req?: Request;
    }): string;
    appLogSections(): Promise<LogSectionModel[]>;
    appLogDays(section?: string): Promise<string[]>;
    appLogHours(day: string, section?: string): Promise<string[]>;
    appLogEntries(input: AppLogFilterInput): Promise<AppLogPage>;
    appLogStats(day: string): Promise<LogStatsModel>;
    clearAppLogs(input: ClearAppLogsInput): Promise<number>;
}
