export type Batch = {
    id: bigint;
    remaining: number;
    expiresAt: Date;
};
export declare function consume(batches: readonly Batch[], units: number): Batch[];
export declare function reconcile(input: {
    lastStock: number;
    stockNow: number;
    orderOut: number;
    orderIn: number;
}): {
    consumed: number;
};
export declare function capToStock(batches: readonly Batch[], stock: number): Batch[];
export declare function expiringN(batch: Batch, stock: number): number;
