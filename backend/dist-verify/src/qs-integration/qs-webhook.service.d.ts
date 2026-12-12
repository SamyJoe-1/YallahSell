import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsSettingsService } from './qs-settings.service';
import { QsShipmentService } from './qs-shipment.service';
import { QsTrackingService } from './qs-tracking.service';
import { OrdersService } from '../orders/orders.service';
export declare const QS_WEBHOOK_HEADER = "x-webhook-token";
export declare function extractReference(body: unknown): string | null;
export declare function referenceKeys(reference: string | null): [string | null, string | null];
export declare function extractEvent(body: unknown): string;
export declare function extractAwb(body: unknown): string | null;
export declare class QsWebhookService {
    private readonly db;
    private readonly settings;
    private readonly tracking;
    private readonly shipments;
    private readonly orders;
    private readonly logger;
    constructor(db: CatalogPrismaService, settings: QsSettingsService, tracking: QsTrackingService, shipments: QsShipmentService, orders: OrdersService);
    rotateToken(actorId: bigint): Promise<string>;
    hasToken(): Promise<boolean>;
    verify(token: string | undefined): Promise<boolean>;
    logCall(summary: string, body: string, ok: boolean, error: string | null): Promise<void>;
    knows(awb: string, reference: string | null): Promise<boolean>;
    handle(awb: string, reference?: string | null): Promise<void>;
}
