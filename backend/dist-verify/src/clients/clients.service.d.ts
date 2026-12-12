import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import type { DatePreset } from '../admin/admin.args';
import { GeoService } from '../geo/geo.service';
import { ActivityService } from '../activity/activity.service';
import { OrderCreateService } from '../orders/order-create.service';
import { OrderMutationsService } from '../orders/order-mutations.service';
import { OrdersService } from '../orders/orders.service';
import { ClientStatsService } from './client-stats.service';
import { ClientListArgs, ClientOrderDefaultsModel, ClientOrderModel, ClientPageModel, ClientPartnerModel, ClientProfileModel, ClientTab, ClientTabCountsModel, CreateClientInput, CreateClientOrderInput, ImportClientRowInput, ImportClientsResultModel, ClientOrderCreatedModel } from './clients.models';
export interface Viewer {
    id: bigint;
    all: boolean;
    agent?: boolean;
}
export interface ClientFilters {
    statuses?: string[];
    merchantIds?: string[];
    productIds?: string[];
    groupIds?: string[];
    dateGte?: Date;
    dateLt?: Date;
}
export declare function dateFilters(preset: DatePreset, from?: string, to?: string): Pick<ClientFilters, 'dateGte' | 'dateLt'>;
export declare class ClientsService {
    private readonly db;
    private readonly cache;
    private readonly stats;
    private readonly geo;
    private readonly activity;
    private readonly orderCreate;
    private readonly mutations;
    private readonly orders;
    private readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService, stats: ClientStatsService, geo: GeoService, activity: ActivityService, orderCreate: OrderCreateService, mutations: OrderMutationsService, orders: OrdersService);
    private static assertTab;
    private static source;
    private scopeKey;
    list(v: Viewer, args: ClientListArgs): Promise<ClientPageModel>;
    groupOptions(v: Viewer): Promise<Array<{
        id: number;
        name: string;
    }>>;
    tabCounts(v: Viewer): Promise<ClientTabCountsModel>;
    private groupsOf;
    exportPage(v: Viewer, args: {
        tab: ClientTab;
        search?: string;
        ids?: bigint[];
        filters?: ClientFilters;
    }, page: number, perPage: number): Promise<{
        total: number;
        rows: Array<Record<string, unknown>>;
    }>;
    private currencySymbols;
    private lastOrders;
    private idLabels;
    profile(v: Viewer, clientId: bigint): Promise<ClientProfileModel>;
    private assertVisible;
    private people;
    private partner;
    merchantsOf(v: Viewer, clientId: bigint): Promise<ClientPartnerModel[]>;
    agentsOf(v: Viewer, clientId: bigint): Promise<ClientPartnerModel[]>;
    ordersOf(v: Viewer, clientId: bigint): Promise<ClientOrderModel[]>;
    setHidden(clientIds: bigint[], hidden: boolean, actorId: bigint): Promise<number>;
    deleteClient(clientId: bigint, actorId: bigint): Promise<void>;
    orderDefaults(v: Viewer, clientId: bigint): Promise<ClientOrderDefaultsModel>;
    createOrder(v: Viewer, input: CreateClientOrderInput, actorId: bigint): Promise<ClientOrderCreatedModel>;
    private assertPlace;
    createClient(input: CreateClientInput, actorId: bigint): Promise<ClientProfileModel>;
    importChunk(rows: ImportClientRowInput[], actorId: bigint): Promise<ImportClientsResultModel>;
}
