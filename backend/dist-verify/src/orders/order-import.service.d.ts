import { OrderMoneyRollupService } from './order-money-rollup.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ActivityService } from '../activity/activity.service';
import { GeoService } from '../geo/geo.service';
import { CacheService } from '../cache/cache.service';
import { ActorLabelService } from './actor-label.service';
import { OrderCreateService } from './order-create.service';
import { type SkipReason } from './order-import.constants';
import type { OrderType } from './order-status';
export interface ImportScope {
    type: OrderType;
    countryId: number;
    merchantId: bigint;
    feeProfileId: number | null;
    feePayerId?: bigint | null;
    dropProfileId?: number | null;
}
export interface PlanRow {
    row: number;
    mobile: string;
    reference?: string | null;
}
export interface PlannedRow {
    row: number;
    groupKey: string;
    phoneE164: string | null;
    error: string | null;
}
export interface PlanResult {
    totalRows: number;
    groupCount: number;
    rows: PlannedRow[];
}
export interface ImportRow {
    row: number;
    product: string;
    name: string;
    mobile: string;
    address: string;
    quantity: string;
    codAmount: string;
    reference?: string | null;
    city?: string | null;
    area?: string | null;
    note?: string | null;
    lat?: string | null;
    lng?: string | null;
    nationalAddress?: string | null;
}
export interface ImportGroup {
    key: string;
    rows: ImportRow[];
}
export interface ImportOutcome {
    row: number;
    groupKey: string;
    ok: boolean;
    reason: SkipReason | null;
    message: string | null;
    orderId: string | null;
    clientName: string;
    phone: string;
    products: string;
}
export interface ImportChunkResult {
    created: number;
    skipped: number;
    outcomes: ImportOutcome[];
    importedPhones: string[];
}
export declare class OrderImportService {
    private readonly db;
    private readonly geo;
    private readonly creates;
    private readonly activity;
    private readonly actorLabels;
    private readonly cache;
    private readonly rollup;
    private static readonly TX_TIMEOUT_MS;
    private static readonly TX_MAX_WAIT_MS;
    constructor(db: CatalogPrismaService, geo: GeoService, creates: OrderCreateService, activity: ActivityService, actorLabels: ActorLabelService, cache: CacheService, rollup: OrderMoneyRollupService);
    plan(scope: ImportScope, rows: PlanRow[]): Promise<PlanResult>;
    importChunk(scope: ImportScope, groups: ImportGroup[], seenPhones: readonly string[], actorId: bigint): Promise<ImportChunkResult>;
    private writeStaged;
    private resolve;
}
