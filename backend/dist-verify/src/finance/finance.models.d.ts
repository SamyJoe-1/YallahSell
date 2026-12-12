export declare enum ProfileOperation {
    call_center = "call_center",
    logistic = "logistic",
    full_operation = "full_operation",
    dropshipping = "dropshipping"
}
export declare class FeeOptionModel {
    key: string;
    group: string;
    label: string;
    labelKey: string;
}
export declare class ProfileFeeLineModel {
    key: string;
    group: string;
    label: string;
    labelKey: string;
    amount: string;
}
export declare class ProfileFeeModel {
    id: string;
    name: string;
    countryId: number;
    countryName: string;
    countryCode: string;
    flagSvg?: string;
    currencyCode: string;
    operation: ProfileOperation;
    payment: boolean;
    deductCost: boolean;
    idPrefix: string | null;
    idSuffix: string | null;
    inventory: boolean;
    public: boolean;
    agencyId?: string;
    agencyLabel?: string;
    callCenterOn: boolean;
    logisticOn: boolean;
    lines: ProfileFeeLineModel[];
    lineCount: number;
}
export declare class ProfileFeeLineInput {
    key: string;
    amount: string;
}
export declare class SaveProfileFeeInput {
    id?: string;
    name: string;
    countryId: number;
    operation: ProfileOperation;
    payment?: boolean;
    inventory?: boolean;
    deductCost?: boolean;
    idPrefix?: string | null;
    idSuffix?: string | null;
    public?: boolean;
    agencyId?: string;
    callCenterOn?: boolean;
    logisticOn?: boolean;
    lines: ProfileFeeLineInput[];
}
