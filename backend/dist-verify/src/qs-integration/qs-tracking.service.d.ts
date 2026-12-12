import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsGateway } from './qs-gateway.service';
import { QsAccountRouter } from './qs-account-router.service';
import { OrdersService } from '../orders/orders.service';
import { ActivityService } from '../activity/activity.service';
import type { QsHistory } from './qs.types';
export interface TrackingEvent {
    status: string;
    at: string;
    reason: string | null;
    proofUrl: string | null;
}
export interface TrackingTimeline {
    awb: string;
    orderId: string;
    currentStatus: string | null;
    updatedAt: string | null;
    syncedAt: string | null;
    events: TrackingEvent[];
}
export interface TrackingView extends TrackingTimeline {
    nextRefreshAt: Date | null;
}
export interface Viewer {
    userId: bigint;
    viewAll: boolean;
    agencyIds?: bigint[] | null;
}
export declare class QsTrackingService {
    private readonly db;
    private readonly gateway;
    private readonly cache;
    private readonly router;
    private readonly activity;
    private readonly orders;
    private readonly logger;
    constructor(db: CatalogPrismaService, gateway: QsGateway, cache: CacheService, router: QsAccountRouter, activity: ActivityService, orders: OrdersService);
    private find;
    private readTimeline;
    private withCooldown;
    publicView(awb: string): Promise<TrackingTimeline | null>;
    awbForOrder(orderId: bigint, v: Viewer): Promise<string>;
    setAwb(orderId: bigint, awb: string, actorId: bigint): Promise<string>;
    view(awb: string, v: Viewer): Promise<TrackingView>;
    refresh(awb: string, v: Viewer): Promise<TrackingView>;
    private pull;
    private pullReturning;
    store(shipmentId: bigint, h: QsHistory): Promise<number>;
    syncOpen(limit?: number): Promise<{
        checked: number;
        added: number;
    }>;
    pullHistory(shipmentId: bigint): Promise<QsHistory | null>;
    syncShipment(shipmentId: bigint): Promise<void>;
}
