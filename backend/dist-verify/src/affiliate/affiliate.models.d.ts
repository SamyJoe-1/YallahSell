export declare class AffiliateRateModel {
    countryId: number;
    countryCode: string;
    countryName: string;
    currencyCode: string;
    amount: string | null;
    upsellAmount: string | null;
    crossAmount: string | null;
}
export declare class AffiliateProfileModel {
    userId: string;
    code: string | null;
    referredCount: number;
    rates: AffiliateRateModel[];
}
export declare class AffiliateRateInput {
    countryId: number;
    amount?: string | null;
    upsellAmount?: string | null;
    crossAmount?: string | null;
}
export declare class AffiliateSetRatesInput {
    userId: string;
    rates: AffiliateRateInput[];
}
