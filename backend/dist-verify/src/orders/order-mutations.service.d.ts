import { OrderMoneyRollupService } from './order-money-rollup.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { OrderApplyService, type StockWarning } from './order-apply.service';
import { type DispatchStage, type OrderStatus } from './order-status';
import { ActorLabelService } from './actor-label.service';
import { OrdersService } from './orders.service';
import { DispatchGateRegistry, type DispatchSource } from './dispatch-gate';
import { NotificationsService } from '../notifications/notifications.service';
export interface ContactInput {
    orderId: bigint;
    channel: 'phone' | 'whatsapp' | 'email';
    result: 'answered' | 'no_answer' | 'sent';
    note?: string | null;
    occurredAt?: Date | null;
}
export declare class OrderMutationsService {
    private readonly db;
    private readonly apply;
    private readonly activity;
    private readonly cache;
    private readonly actorLabels;
    private readonly orders;
    private readonly notifications;
    private readonly gates;
    private readonly rollup;
    private readonly perOrderLogger;
    constructor(db: CatalogPrismaService, apply: OrderApplyService, activity: ActivityService, cache: CacheService, actorLabels: ActorLabelService, orders: OrdersService, notifications: NotificationsService, gates: DispatchGateRegistry, rollup: OrderMoneyRollupService);
    private load;
    private moveStatus;
    private stampShipHandled;
    private invalidate;
    private bumpStockViews;
    private bumpOwnerFees;
    transition(id: bigint, to: OrderStatus, actorId: bigint, cancelReasonId?: number | null, delayedTo?: Date | null, source?: DispatchSource, deferInvalidate?: boolean): Promise<StockWarning[]>;
    private invalidateMany;
    bulkTransition(orderIds: bigint[], to: OrderStatus, actorId: bigint, cancelReasonId?: number | null, delayedTo?: Date | null, source?: DispatchSource): Promise<{
        moved: number;
        skipped: number;
        failed: number;
        outcomes: Array<{
            orderId: string;
            kind: 'moved' | 'skipped' | 'failed';
            message: string | null;
        }>;
        stockWarnings: StockWarning[];
    }>;
    backToPending(id: bigint, actorId: bigint): Promise<void>;
    advanceDispatchStage(id: bigint, to: DispatchStage, actorId: bigint): Promise<void>;
    reset(id: bigint, actorId: bigint): Promise<void>;
    private runPerOrder;
    bulkMarkPaid(orderIds: bigint[], actorId: bigint): Promise<{
        moved: number;
        skipped: number;
        failed: number;
        outcomes: Array<{
            orderId: string;
            kind: "moved" | "skipped" | "failed";
            message: string | null;
        }>;
        stockWarnings: StockWarning[];
    }>;
    bulkRefund(orderIds: bigint[], actorId: bigint): Promise<{
        moved: number;
        skipped: number;
        failed: number;
        outcomes: Array<{
            orderId: string;
            kind: "moved" | "skipped" | "failed";
            message: string | null;
        }>;
        stockWarnings: StockWarning[];
    }>;
    bulkReset(orderIds: bigint[], actorId: bigint): Promise<{
        moved: number;
        skipped: number;
        failed: number;
        outcomes: Array<{
            orderId: string;
            kind: "moved" | "skipped" | "failed";
            message: string | null;
        }>;
        stockWarnings: StockWarning[];
    }>;
    assign(actorId: bigint, orderIds: bigint[], agentId: bigint | null): Promise<number>;
    logContact(input: ContactInput, actorId: bigint): Promise<void>;
    assertItemsEditable(status: OrderStatus): void;
}
