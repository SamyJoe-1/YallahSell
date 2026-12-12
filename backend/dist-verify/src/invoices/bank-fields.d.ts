export interface BankField {
    key: string;
    value: string;
}
export declare const BANK_FIELDS_MAX = 100;
export declare const BANK_FIELD_KEY_MAX = 80;
export declare const BANK_FIELD_VALUE_MAX = 500;
export declare function bankFields(json: unknown): BankField[];
export declare function bankLabel(bankName: string, json: unknown): string;
