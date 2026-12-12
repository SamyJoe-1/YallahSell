export type FeeGroup = 'call_center' | 'logistic';
export interface FeeOption {
    key: string;
    group: FeeGroup;
    label: string;
    labelKey: string;
    retired?: boolean;
}
export declare const FEE_OPTIONS: readonly FeeOption[];
export declare function findFeeOption(key: string): FeeOption | undefined;
export declare const GROUPS_FOR_OPERATION: Readonly<Record<'call_center' | 'logistic' | 'full_operation' | 'dropshipping', readonly FeeGroup[]>>;
export declare function isValidFeeAmount(raw: unknown): raw is string;
