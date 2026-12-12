export interface LogStatsSink {
    incrMany(key: string, deltas: ReadonlyMap<string, number>, ttlSec: number): Promise<void>;
    readHash(key: string): Promise<Record<string, string> | null>;
    drop(key: string): Promise<void>;
    readonly available: boolean;
}
export declare function statsKey(day: string): string;
export declare const logStats: {
    setSink(next: LogStatsSink): void;
    record(input: {
        section?: string;
        op?: string;
        route?: string;
        ok: boolean;
    }): void;
    flushNow(): Promise<void>;
    read(day: string): Promise<Record<string, string> | null>;
    reset(day: string): Promise<void>;
    isAvailable(): boolean;
};
export interface StatRow {
    key: string;
    ok: number;
    err: number;
    errorRate: number;
}
export interface StatsSnapshot {
    available: boolean;
    total: StatRow;
    sections: StatRow[];
    operations: StatRow[];
    routes: StatRow[];
}
export declare function foldStats(hash: Record<string, string> | null): StatsSnapshot;
