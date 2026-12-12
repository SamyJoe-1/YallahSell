export declare class MarginProfileModel {
    id: string;
    countryId: number;
    merchantId?: string;
    merchantLabel?: string;
    agencyId?: string;
    agencyLabel?: string;
    countryName: string;
    countryCode: string;
    flagSvg?: string;
    currencyCode: string;
    currencySymbol?: string;
    merchantProfit?: string;
    systemFee?: string;
    autoUplift?: string;
    floor?: string;
    primaryMargin?: string;
    operationFee?: string;
    updatedAt: string;
}
export declare class SaveMarginProfileInput {
    id?: string;
    countryId: number;
    merchantId?: string;
    agencyId?: string;
    merchantProfit?: string;
    systemFee?: string;
    autoUplift?: string;
    primaryMargin?: string;
}
