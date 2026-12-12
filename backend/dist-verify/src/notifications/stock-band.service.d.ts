import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { NotificationsService } from './notifications.service';
import type { StagedNotification } from './notifications.types';
type Tx = Pick<CatalogPrismaService, '$queryRaw' | '$queryRawUnsafe' | '$executeRaw' | '$executeRawUnsafe'>;
export type StockBand = 'ok' | 'low' | 'critical' | 'out';
export declare class StockBandService {
    private readonly db;
    private readonly notifications;
    private static readonly logger;
    private static readonly SEVERITY;
    static bandOf(stock: number): StockBand;
    private static readonly TYPE;
    constructor(db: CatalogPrismaService, notifications: NotificationsService);
    apply(tx: Tx, skuIds: bigint[], actorId: bigint | null): Promise<StagedNotification[]>;
    applyAndPublish(skuIds: bigint[], actorId: bigint | null): Promise<void>;
}
export {};
