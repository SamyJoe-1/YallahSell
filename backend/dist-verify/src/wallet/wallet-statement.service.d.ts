import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AdminExportService } from '../admin/admin.export.service';
import type { ExportJobModel } from '../admin/admin.models';
import { PdfDocumentService } from '../export/pdf-document.service';
import type { WalletViewer } from './wallet.service';
import { type WalletTxnListArgs } from './wallet.models';
export interface LocalView {
    currency: string;
    opening: Prisma.Decimal;
    closing: Prisma.Decimal;
    credits: Prisma.Decimal;
    debits: Prisma.Decimal;
}
export interface StatementFilter {
    where: Prisma.WalletJournalWhereInput;
    countryIds: number[];
    labels: string[];
}
type JournalRow = Prisma.WalletJournalGetPayload<Record<string, never>>;
export declare class WalletStatementService {
    private readonly db;
    private readonly jobs;
    private readonly pdf;
    private readonly logger;
    private static readonly CHUNK;
    private static readonly MAX_LINES;
    constructor(db: CatalogPrismaService, jobs: AdminExportService, pdf: PdfDocumentService);
    start(viewer: WalletViewer, args: WalletTxnListArgs): Promise<ExportJobModel>;
    build(userId: bigint, window: {
        gte?: Date;
        lt?: Date;
    }, generatedBy: bigint, progress: (done: number, total: number) => Promise<void>, filter?: StatementFilter | null): Promise<Buffer>;
    compute(userId: bigint, window: {
        gte?: Date;
        lt?: Date;
    }, progress?: (done: number, total: number) => Promise<void>, filter?: StatementFilter | null): Promise<{
        filtered: boolean;
        opening: Prisma.Decimal | null;
        closing: Prisma.Decimal | null;
        credits: Prisma.Decimal;
        debits: Prisma.Decimal;
        creditCount: number;
        debitCount: number;
        lineCount: number;
        lines: JournalRow[];
        truncated: boolean;
        reconciled: boolean;
        recordsStart: Date | null;
        broughtForward: Prisma.Decimal | null;
        periodStart: Date | null;
        periodEnd: Date | null;
        local: LocalView | null;
        broughtForwardNote: string | null;
    }>;
    private userLabel;
}
export declare function statementFilter(args: WalletTxnListArgs): StatementFilter;
export declare function describe(l: {
    event: string;
    orderId: bigint | null;
    note: string | null;
}): string;
export declare function usd(v: Prisma.Decimal): string;
export declare function money(v: Prisma.Decimal): string;
export {};
