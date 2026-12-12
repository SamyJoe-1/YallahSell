import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { DispatchSource } from '../orders/dispatch-gate';
import { OrdersService } from '../orders/orders.service';
export interface QsAttemptRow {
    id: bigint;
    orderId: bigint;
    epoch: number;
    source: DispatchSource;
    actorId: bigint | null;
    ok: boolean;
    awb: string | null;
    message: string | null;
    createdAt: Date;
    shipmentState: string | null;
    orderStatus: string | null;
}
export interface QsAttemptFilter {
    page: number;
    perPage: number;
    search?: string;
    from?: Date;
    to?: Date;
    onlyFailed?: boolean;
}
export declare class QsAttemptService {
    private readonly db;
    private readonly orders;
    private readonly logger;
    constructor(db: CatalogPrismaService, orders: OrdersService);
    record(orderId: bigint, actorId: bigint | null, source: DispatchSource, ok: boolean, message: string | null, awbHint?: string | null): Promise<void>;
    list(f: QsAttemptFilter): Promise<{
        items: QsAttemptRow[];
        total: number;
        page: number;
        totalPages: number;
    }>;
    prune(days?: number): Promise<void>;
}
