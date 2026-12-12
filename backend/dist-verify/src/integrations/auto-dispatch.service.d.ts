import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderMutationsService } from '../orders/order-mutations.service';
export declare const AUTO_DISPATCH_MERCHANT_IDS: ReadonlySet<string>;
export declare const AUTO_DISPATCH_SHAPES: ({
    type: "logistic";
    dropProfileId?: undefined;
    callCenterOn?: undefined;
    logisticOn?: undefined;
} | {
    type: "drop_shipping";
    dropProfileId: {
        not: null;
    };
    callCenterOn: boolean;
    logisticOn: boolean;
})[];
export declare class AutoDispatchService {
    private readonly db;
    private readonly mutations;
    private static readonly logger;
    constructor(db: CatalogPrismaService, mutations: OrderMutationsService);
    run(orderIds: bigint[]): Promise<void>;
}
