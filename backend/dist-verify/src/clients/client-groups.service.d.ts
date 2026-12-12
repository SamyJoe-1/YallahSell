import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { OrdersService } from '../orders/orders.service';
import { ClientGroupMode, ClientGroupPageModel, ClientGroupRefModel } from './client-groups.models';
export declare class ClientGroupsService {
    private readonly db;
    private readonly cache;
    private readonly activity;
    private readonly orders;
    constructor(db: CatalogPrismaService, cache: CacheService, activity: ActivityService, orders: OrdersService);
    private changed;
    options(): Promise<ClientGroupRefModel[]>;
    list(args: {
        page: number;
        perPage: number;
        search?: string;
    }): Promise<ClientGroupPageModel>;
    private userNames;
    private symbols;
    create(rawName: string, actorId: bigint): Promise<ClientGroupRefModel>;
    rename(id: number, rawName: string, actorId: bigint): Promise<ClientGroupRefModel>;
    private static dup;
    remove(id: number, actorId: bigint): Promise<void>;
    setForClients(clientIds: bigint[], groupIds: number[], mode: ClientGroupMode, actorId: bigint): Promise<number>;
    setAgents(groupId: number, agentIds: bigint[], actorId: bigint): Promise<void>;
}
