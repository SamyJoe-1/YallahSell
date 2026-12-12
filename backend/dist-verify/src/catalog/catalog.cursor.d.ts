export interface Cursor {
    v: string;
    id: number;
}
export declare function encodeCursor(c: Cursor): string;
export declare function decodeCursor(raw: string): Cursor;
