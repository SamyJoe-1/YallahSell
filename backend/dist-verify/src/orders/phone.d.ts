export interface NormalisedPhone {
    code: string;
    national: string;
    e164: string;
}
export declare class PhoneError extends Error {
}
export declare function normalisePhone(raw: string, preferredCode: string, knownCodes: readonly string[]): NormalisedPhone;
export declare function normalisePhoneImport(raw: string, preferredCode: string, knownCodes: readonly string[]): NormalisedPhone;
export declare function normalisePhoneLoose(raw: string, preferredCode: string, knownCodes: readonly string[]): NormalisedPhone;
export declare function formatPhone(code: string, national: string): string;
