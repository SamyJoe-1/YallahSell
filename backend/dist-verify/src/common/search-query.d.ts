export interface ParsedSearch {
    id: bigint | null;
    words: string[];
}
export declare function parseSearch(raw?: string | null): ParsedSearch;
export declare function searchWhere<T>(raw: string | null | undefined, fieldsFor: (word: string) => T[], idWhere: (id: bigint) => T | null): {
    AND: {
        OR: T[];
    }[];
} | {
    OR: T[];
} | undefined;
export declare function intId(id: bigint): number | null;
