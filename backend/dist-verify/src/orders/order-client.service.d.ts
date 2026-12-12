import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { GeoService } from '../geo/geo.service';
import { ActorLabelService } from './actor-label.service';
import { ClientStatsService } from '../clients/client-stats.service';
export interface UpdateClientInput {
    orderId: bigint;
    name: string;
    phoneCode: string;
    phone: string;
    phoneAlt?: string | null;
    email?: string | null;
    cityId?: bigint | null;
    areaId?: bigint | null;
    nationalAddress?: string | null;
    address?: string | null;
    lat?: string | null;
    lng?: string | null;
    note?: string | null;
    extra?: Array<{
        key: string;
        value: string;
    }> | null;
}
export declare class OrderClientService {
    private readonly db;
    private readonly geo;
    private readonly activity;
    private readonly cache;
    private readonly actorLabels;
    private readonly clientStats;
    constructor(db: CatalogPrismaService, geo: GeoService, activity: ActivityService, cache: CacheService, actorLabels: ActorLabelService, clientStats: ClientStatsService);
    private static coordinate;
    private static extra;
    private resolvePlace;
    private upsertClient;
    update(input: UpdateClientInput, actorId: bigint): Promise<void>;
}
