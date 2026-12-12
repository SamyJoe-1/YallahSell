import { type PhoneCheckInput } from './phone-normalizer';
export declare const INVALID_PHONE_MESSAGE = "This is not a valid phone number";
export declare function requireValidPhone(input: PhoneCheckInput): string;
export declare function resolvePhoneForSave(input: {
    raw: string | null | undefined;
    dialCode?: string | null;
    country?: string | null;
    current?: string | null;
}): string | null;
