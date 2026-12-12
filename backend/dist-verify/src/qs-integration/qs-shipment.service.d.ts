import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsGateway } from './qs-gateway.service';
import { QsAccountService } from './qs-account.service';
import { QsTrackingService } from './qs-tracking.service';
import { QsAccountRouter } from './qs-account-router.service';
import { OrdersService } from '../orders/orders.service';
import { QsSettingsService } from './qs-settings.service';
import type { QsSettings } from './qs-settings.service';
import { QsAttemptService } from './qs-attempt.service';
import type { DispatchSource } from '../orders/dispatch-gate';
import type { QsOrderMover } from './qs-order-mover';
export type PushOutcome = 'pushed' | 'already' | 'out_of_stock' | 'invalid' | 'failed' | 'skipped';
export interface PushResult {
    orderId: bigint;
    outcome: PushOutcome;
    awb: string | null;
    moved: boolean;
    message: string;
}
export interface PushOptions {
    actorId: bigint;
    moveOrders: boolean;
    source?: DispatchSource;
}
export declare class QsShipmentService {
    private readonly db;
    private readonly gateway;
    private readonly settings;
    private readonly mover;
    private readonly attempts;
    private readonly accounts;
    private readonly tracking;
    private readonly router;
    private readonly orders;
    private readonly logger;
    constructor(db: CatalogPrismaService, gateway: QsGateway, settings: QsSettingsService, mover: QsOrderMover, attempts: QsAttemptService, accounts: QsAccountService, tracking: QsTrackingService, router: QsAccountRouter, orders: OrdersService);
    pushOrders(ids: bigint[], opts: PushOptions): Promise<PushResult[]>;
    private ordered;
    private pushOne;
    private finishExisting;
    private markBlocked;
    private moveToDip;
    syncOpen(limit?: number): Promise<{
        checked: number;
        delivered: number;
        returned: number;
        cancelled: number;
        unknownAwb: number;
        unrecognisedCodes: string[];
        error: string | null;
    }>;
    applyStatus(shipmentId: bigint, t: {
        code: string;
        substatus: string;
        updatedOn: string | null;
    }, cfg: QsSettings): Promise<{
        outcome: 'open' | 'closed' | 'noop';
        status: 'dip' | 'delivered' | 'returned';
        hold: boolean;
        recognised: boolean;
    }>;
    private applyFinalMove;
    reconcile(): Promise<{
        repushed: number;
        moved: number;
        finalised: number;
    }>;
    catchUpWfd(limit?: number): Promise<PushResult[]>;
    forgiveAttempts(orderIds: bigint[]): Promise<void>;
    retry(shipmentIds: bigint[]): Promise<number>;
    private loadHeldAwbs;
    private adoptEarlierParcel;
    private purgeStaleRows;
    private checkLocalStock;
    private logRefusal;
    private loadOrders;
    private loadItems;
}
