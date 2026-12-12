import { Prisma } from '../prisma/catalog/generated';
type Tx = Prisma.TransactionClient;
export declare function moveTotals(tx: Tx, deltas: ReadonlyMap<bigint, number> | Array<[bigint, number]>): Promise<void>;
export declare function moveOfferUnits(tx: Tx, moves: ReadonlyArray<[bigint, number]>): Promise<void>;
export declare function listIdsOf(tx: Tx, skuIds: readonly bigint[]): Promise<Map<bigint, bigint>>;
export declare function resolveOrCreate(tx: Tx, args: {
    countryId: number;
    code: string;
    productId: number;
    varietyKey: string;
}): Promise<bigint>;
export declare function refreshFlags(tx: Tx, ids: Iterable<bigint>): Promise<void>;
export declare function dropOrphans(tx: Tx, ids: Iterable<bigint>): Promise<void>;
export declare function lockForAllocation(tx: Tx, skuListIds: readonly bigint[]): Promise<Map<bigint, {
    code: string;
    productId: number;
    total: number;
    rows: Array<{
        skuId: string;
        stock: number;
        ownerKey: bigint;
    }>;
}>>;
export {};
