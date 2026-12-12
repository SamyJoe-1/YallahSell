import { PerfLogFilterInput, RecordPageViewInput } from './dto/perf.inputs';
import { PerfLogPage } from './perf.models';
export declare class PerfResolver {
    recordPageView(input: RecordPageViewInput): boolean;
    clearPerfLogs(): Promise<number>;
    perfLogDays(): Promise<string[]>;
    perfLogHours(day: string): Promise<string[]>;
    perfLogEntries(input: PerfLogFilterInput): Promise<PerfLogPage>;
}
