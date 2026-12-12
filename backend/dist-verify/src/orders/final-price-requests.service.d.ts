import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ActivityService } from '../activity/activity.service';
import { ActorLabelService } from './actor-label.service';
import { OrderItemsService } from './order-items.service';
import { CacheService } from '../cache/cache.service';
export interface FinalPriceRequestView {
    id: string;
    orderId: string;
    status: 'pending' | 'approved' | 'rejected';
    oldTotal: string;
    newTotal: string;
    rejectReason: string | null;
    requestedById: string;
    requestedByName: string | null;
    decidedByName: string | null;
    createdAt: Date;
    decidedAt: Date | null;
}
export declare class FinalPriceRequestsService {
    private readonly db;
    private readonly items;
    private readonly activity;
    private readonly actorLabels;
    private readonly cache;
    constructor(db: CatalogPrismaService, items: OrderItemsService, activity: ActivityService, actorLabels: ActorLabelService, cache: CacheService);
    request(orderId: bigint, total: string, actorId: bigint): Promise<void>;
    decide(requestId: bigint, approve: boolean, reason: string | null, actorId: bigint): Promise<{
        orderId: bigint;
    }>;
    latestForOrder(orderId: bigint): Promise<FinalPriceRequestView | null>;
    byId(id: bigint): Promise<FinalPriceRequestView | null>;
    pendingByOrder(orderIds: bigint[]): Promise<Map<string, string>>;
    private view;
}
