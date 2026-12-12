export interface ParsedRow {
    sheetRow: number;
    cells: string[];
}
export interface ParsedSheet {
    headers: string[];
    rows: ParsedRow[];
    totalRows: number;
    truncated: boolean;
}
export interface ReportRow {
    row: number;
    status: string;
    orderId: string;
    clientName: string;
    phone: string;
    products: string;
    reason: string;
    detail: string;
}
export declare class OrderSheetService {
    private readonly logger;
    private readonly serviceUrl;
    private static readonly PARSE_TIMEOUT_MS;
    private static readonly ENCODE_TIMEOUT_MS;
    parse(bytes: Buffer, format: 'csv' | 'xlsx'): Promise<ParsedSheet>;
    template(): Promise<{
        buf: Buffer;
        filename: string;
    }>;
    report(rows: ReportRow[]): Promise<{
        buf: Buffer;
        filename: string;
    }>;
    private encode;
    private call;
}
