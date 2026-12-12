export declare function unallocated(total: number, liveRows: readonly number[]): number;
export interface AllocationRow {
    skuId: string;
    stock: number;
}
export interface AllocationPlan {
    rows: Array<{
        skuId: string;
        from: number;
        to: number;
    }>;
    totalDelta: number;
    excess: number;
    unallocatedAfter: number;
}
export declare class AllocationError extends Error {
    readonly excessInfo?: {
        excess: number;
        totalDelta: number;
    } | undefined;
    constructor(message: string, excessInfo?: {
        excess: number;
        totalDelta: number;
    } | undefined);
}
export declare function planAllocation(total: number, rows: readonly AllocationRow[], moves: ReadonlyMap<string, number>, confirmExcess: boolean): AllocationPlan;
export type SyncDecision = {
    kind: 'single';
    skuId: string;
    from: number;
    to: number;
    totalTo: number;
} | {
    kind: 'pooled';
    totalFrom: number;
    totalTo: number;
    unallocatedAfter: number;
};
export declare function planSync(total: number, liveRows: readonly AllocationRow[], qsQuantity: number): SyncDecision;
