import { type CountryCode, type NumberType } from 'libphonenumber-js/max';
export type PhoneRejectReason = 'EMPTY' | 'NOT_A_NUMBER' | 'UNKNOWN_DIAL_CODE' | 'TOO_SHORT' | 'TOO_LONG' | 'INVALID_FOR_COUNTRY' | 'UNSUPPORTED_TYPE';
export interface PhoneCheckInput {
    raw: string;
    dialCode?: string | null;
    country?: string | null;
}
export type PhoneCheckResult = {
    ok: true;
    e164: string;
    callingCode: string;
    nationalNumber: string;
    country: CountryCode | null;
    type: NumberType;
    dialCodeSwitched: boolean;
} | {
    ok: false;
    reason: PhoneRejectReason;
    message: string;
};
export declare function normalizePhone(input: PhoneCheckInput): PhoneCheckResult;
