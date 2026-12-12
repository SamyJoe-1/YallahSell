import { GoogleOAuthService } from './google-oauth.service';
export type WriterMode = 'account';
export declare const CHECKPOINT_HEADERS: {
    readonly status: "fetch_status";
    readonly fetch: "fetch";
    readonly logs: "fetch_logs";
};
export interface ResolvedWriter {
    mode: WriterMode;
    actor: string;
    token(): Promise<string>;
}
export interface WriterResolution {
    writer: ResolvedWriter | null;
    reason?: string;
    readOnlyAccount?: boolean;
}
export interface SheetMeta {
    title: string;
    tabs: Array<{
        title: string;
        sheetId: number;
        columnCount: number;
    }>;
}
export interface CheckpointColumns {
    status: number;
    fetch: number;
    logs: number;
    created: boolean;
    headerSig: string;
}
export interface CheckpointWrite {
    row: number;
    status?: 'success' | 'failed' | 'retrying' | '';
    fetch?: string;
    logs?: string;
}
export declare class GoogleSheetsWriterService {
    private readonly oauth;
    private static readonly logger;
    constructor(oauth: GoogleOAuthService);
    resolveWriter(oauthAccountId: bigint | null | undefined): Promise<WriterResolution>;
    getMeta(token: string, spreadsheetId: string): Promise<SheetMeta>;
    readValues(token: string, spreadsheetId: string, range: string): Promise<string[][]>;
    batchGet(token: string, spreadsheetId: string, ranges: string[]): Promise<Record<string, string[][]>>;
    ensureColumns(writerToken: string, spreadsheetId: string, sheetName: string | null, header: string[]): Promise<CheckpointColumns>;
    writeCheckpoints(writerToken: string, spreadsheetId: string, sheetName: string | null, cols: CheckpointColumns, rows: CheckpointWrite[]): Promise<void>;
    private writeCheckpointChunk;
    private colourRows;
    clearDataRows(token: string, spreadsheetId: string, sheetName: string | null, lastCol: string): Promise<void>;
    private getJson;
    private batchUpdate;
}
export declare class SheetsHttpError extends Error {
    readonly status: number;
    readonly body: string;
    constructor(status: number, body: string);
}
export declare function cellText(v: unknown): string;
export declare function columnLetter(index: number): string;
export declare function cellRange(sheetName: string | null, row1Based: number, col0Based: number): string;
export declare function headerSignature(header: string[]): string;
