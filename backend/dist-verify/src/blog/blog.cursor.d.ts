export interface FeedCursor {
    at: Date;
    id: bigint;
}
export declare function encodeCursor(at: Date, id: bigint): string;
export declare function decodeCursor(raw: string | null | undefined): FeedCursor | null;
