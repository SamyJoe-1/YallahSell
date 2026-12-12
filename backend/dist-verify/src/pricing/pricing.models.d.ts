export declare class PricingSkuRow {
    skuId: string;
    code: string;
    variety?: string;
    countryId: number;
    countryCode: string;
    currencySymbol: string;
    traderPrice?: string;
    sellPrice?: string;
    upSellPrice?: string;
    isFreeGift: boolean;
    crossSellMode: string;
    crossSellCount: number;
    minPrice?: string;
    autoPrice?: string;
    primaryMinPrice?: string;
    primaryAutoPrice?: string;
}
export declare class PricingGroup {
    merchantKey: string;
    merchantLabel?: string;
    saleType: string;
    rows: PricingSkuRow[];
}
export declare class ProductPricingModel {
    productId: number;
    title: string;
    groups: PricingGroup[];
    unconfiguredCountries: string[];
}
export declare class PricingRowInput {
    skuId: string;
    merchantKey: string;
    sellPrice?: string;
    upSellPrice?: string;
    isFreeGift: boolean;
    crossSellMode: string;
}
export declare class SaveProductPricingInput {
    productId: number;
    rows: PricingRowInput[];
}
export declare class CrossSellCandidateSku {
    skuId: string;
    code: string;
    variety?: string;
    countryId: number;
    countryCode: string;
    currencySymbol: string;
    traderPrice?: string;
    crossSellPrice?: string;
    minPrice?: string;
    autoPrice?: string;
}
export declare class CrossSellCandidate {
    productId: number;
    title: string;
    thumbnail?: string;
    selected: boolean;
    skus: CrossSellCandidateSku[];
}
export declare class CrossSellBoardModel {
    sourceSkuId: string;
    sourceCode: string;
    countryCode: string;
    merchantKey: string;
    autoFill: boolean;
    candidates: CrossSellCandidate[];
}
export declare class CrossSellTargetInput {
    skuId: string;
    price: string;
}
export declare class SaveCrossSellInput {
    sourceSkuId: string;
    merchantKey: string;
    targets: CrossSellTargetInput[];
    replace?: boolean;
}
