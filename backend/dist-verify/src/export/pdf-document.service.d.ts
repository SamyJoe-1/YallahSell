export interface PdfColumn {
    header: string;
    align?: 'left' | 'right';
    width?: number | 'auto' | '*';
}
export interface PdfSection {
    heading: string;
    note?: string;
    columns: PdfColumn[];
    rows: Array<Array<string | number | null | undefined>>;
    pageBreakBefore?: boolean;
    footerRow?: Array<string | number | null | undefined>;
    zebra?: boolean;
}
export interface PdfSummaryLine {
    label: string;
    value: string;
    strong?: boolean;
}
export interface PdfDocOptions {
    title: string;
    meta: string[];
    sections: PdfSection[];
    landscape?: boolean;
    summary?: PdfSummaryLine[];
    summaryNote?: string;
    runningHeader?: string;
}
export declare class PdfDocumentService {
    private readonly logger;
    private readonly printer;
    constructor();
    render(opts: PdfDocOptions): Promise<Buffer>;
    private table;
}
