import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import { OrderMoneyRollupService } from './order-money-rollup.service';
import { OrderMutationsService } from './order-mutations.service';
import { FeeWaiverService } from './fee-waiver.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { GeoService } from '../geo/geo.service';
import { ActorLabelService } from './actor-label.service';
import { SignalsService } from '../signals/signals.service';
import { type NormalisedPhone } from './phone';
import { type OrderShape } from './order-intake';
import { type DropProfileRef } from './drop-phases';
import type { OrderType } from './order-status';
type Tx = Prisma.TransactionClient;
export interface IntakeContext {
    countryId: number;
    currencyCode: string;
    exchangeRate: Prisma.Decimal;
    dialCode: string;
    merchantId: bigint;
    merchantLabel: string;
    feeProfileId: number | null;
    feePayerId?: bigint | null;
    dropProfile: DropProfileRef | null;
    shape: OrderShape;
}
export interface CreateOrderInput {
    type: OrderType;
    merchantId: bigint;
    countryId: number;
    feeProfileId?: number | null;
    dropProfileId?: number | null;
    clientName: string;
    phoneCode: string;
    phone: string;
    cityId?: bigint | null;
    areaId?: bigint | null;
    lat?: string | null;
    lng?: string | null;
    address?: string | null;
    nationalAddress?: string | null;
}
export declare class OrderCreateService {
    private readonly db;
    private readonly geo;
    private readonly cache;
    private readonly activity;
    private readonly actorLabels;
    private readonly signals;
    private readonly rollup;
    private readonly inHouse;
    private readonly mutations;
    private readonly feeWaiver;
    constructor(db: CatalogPrismaService, geo: GeoService, cache: CacheService, activity: ActivityService, actorLabels: ActorLabelService, signals: SignalsService, rollup: OrderMoneyRollupService, inHouse: InHouseMerchantsService, mutations: OrderMutationsService, feeWaiver: FeeWaiverService);
    grantFeeFree(tx: Prisma.TransactionClient, merchantId: bigint, n: number): Promise<number>;
    private readonly logger;
    coldAssignment(merchantId: bigint, actorId: bigint): Promise<{
        agentId: bigint;
        assignedAt: Date;
    } | Record<string, never>>;
    resolveContext(type: OrderType, merchantId: bigint, countryId: number, feeProfileId: number | null, dropProfileId?: number | null): Promise<IntakeContext>;
    private activeAgencyOf;
    private agencyProfileFor;
    private vetDropProfile;
    feeProfiles(type: OrderType, countryId: number): Promise<Array<{
        id: number;
        name: string;
        isPublic: boolean;
        inventory: boolean;
        payment: boolean;
    }>>;
    feeProfileScope(id: number): Promise<{
        id: number;
        countryId: number;
        operation: string;
    } | null>;
    static upsertClient(tx: Tx, phone: NormalisedPhone, data: {
        name: string;
        countryId: number;
        cityId: bigint | null;
        areaId: bigint | null;
        address: string | null;
        nationalAddress?: string | null;
        note?: string | null;
        lat: Prisma.Decimal | null;
        lng: Prisma.Decimal | null;
    }): Promise<bigint>;
    static coordinate(value: string | null | undefined, limit: number, label: string): Prisma.Decimal | null;
    static assertCoordinatePair(lat: Prisma.Decimal | null, lng: Prisma.Decimal | null): void;
    private resolvePlace;
    create(input: CreateOrderInput, actorId: bigint): Promise<{
        id: string;
    }>;
}
export {};
