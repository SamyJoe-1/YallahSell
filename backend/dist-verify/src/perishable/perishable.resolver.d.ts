import type { AuthContextUser } from '../auth/auth.types';
import { PerishableBatchModel, PerishableSetInput, PerishableSplitInput, PerishableStatusModel, SkuExpiredStockInput, SkuExpiredStockModel } from './perishable.models';
import { PerishableService } from './perishable.service';
export declare class PerishableResolver {
    private readonly perishable;
    constructor(perishable: PerishableService);
    perishableBatches(productId: number): Promise<PerishableBatchModel[]>;
    perishableStatus(productIds: number[]): Promise<PerishableStatusModel[]>;
    productsSetPerishable(input: PerishableSetInput, me: AuthContextUser): Promise<number>;
    perishableReset(productId: number, skuId: string, me: AuthContextUser): Promise<PerishableBatchModel[]>;
    perishableSplit(input: PerishableSplitInput, me: AuthContextUser): Promise<PerishableBatchModel[]>;
    skuSetExpiredStock(input: SkuExpiredStockInput, me: AuthContextUser): Promise<SkuExpiredStockModel>;
}
