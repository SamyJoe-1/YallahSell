import type { AuthContextUser } from '../auth/auth.types';
import { PricingService } from './pricing.service';
import { CrossSellBoardModel, ProductPricingModel, SaveCrossSellInput, SaveProductPricingInput } from './pricing.models';
export declare class PricingResolver {
    private readonly pricing;
    constructor(pricing: PricingService);
    productPricing(productId: number, me: AuthContextUser): Promise<ProductPricingModel>;
    saveProductPricing(input: SaveProductPricingInput, me: AuthContextUser): Promise<number>;
    crossSellBoard(me: AuthContextUser, sourceSkuId: string, merchantKey: string, search?: string, onlySelected?: boolean): Promise<CrossSellBoardModel>;
    saveCrossSell(input: SaveCrossSellInput, me: AuthContextUser): Promise<number>;
}
