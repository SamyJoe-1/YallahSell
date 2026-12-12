export declare const PREFIX_MAX_LEN = 5;
export declare const SUFFIX_MAX_LEN = 5;
export declare function prefixProblem(prefix: string): string | null;
export declare function suffixProblem(suffix: string): string | null;
export declare function normalizePrefix(raw: string | null | undefined): string | null;
export declare function normalizeSuffix(raw: string | null | undefined): string | null;
export declare function displayOrderId(id: bigint | string | number, prefix: string | null | undefined, suffix?: string | null | undefined): string;
export declare function splitPrefixedId(token: string): {
    prefix: string;
    id: bigint;
} | null;
export declare function splitSuffixedId(token: string): {
    id: bigint;
    suffix: string;
} | null;
export declare function splitDecoratedId(token: string): {
    prefix: string | null;
    id: bigint;
    suffix: string | null;
} | null;
