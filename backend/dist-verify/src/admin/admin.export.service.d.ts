import { CacheService } from '../cache/cache.service';
import { ExportJobModel } from './admin.models';
import { AdminListArgs } from './admin.args';
export interface ExportChunk {
    rows: object[];
    total: number;
    consumed?: number;
    extraRows?: object[];
}
export interface ExportSheet {
    name: string;
    columns: ExportColumn[];
}
export type ExportFetcher = (page: number, perPage: number) => Promise<ExportChunk>;
export interface ExportColumn {
    key: string;
    label: string;
    type?: 'text' | 'int' | 'number' | 'plain' | 'date' | 'bool' | 'image';
    width?: number;
    sumIf?: {
        key: string;
        value: string;
    };
    filter?: boolean;
}
export type ExportExt = 'xlsx' | 'xls' | 'pdf' | 'csv' | 'xml' | 'json';
export type CustomJobWork = (progress: (done: number, total: number) => Promise<void>) => Promise<Buffer>;
export declare class AdminExportService {
    private readonly cache;
    private readonly logger;
    private static readonly NS;
    private static readonly JOB_TTL_SEC;
    private static readonly LINK_TTL_SEC;
    private static readonly CHUNK;
    private static readonly MAX_ROWS;
    private readonly dir;
    private readonly serviceUrl;
    constructor(cache: CacheService);
    private key;
    private put;
    start(opts: {
        kind: string;
        columns: ExportColumn[];
        extraSheet?: ExportSheet;
        args: AdminListArgs;
        ownerId: bigint;
    }, fetch: ExportFetcher): Promise<ExportJobModel>;
    private run;
    encode(filename: string, columns: ExportColumn[], rows: object[], extraSheet?: ExportSheet & {
        rows: object[];
    }): Promise<Buffer>;
    encodePlain(columns: readonly string[], rows: object[]): Promise<Buffer>;
    publishLink(buf: Buffer, filename: string, ext: ExportExt): Promise<string>;
    openLink(token: string): Promise<{
        buf: Buffer;
        filename: string;
        contentType: string;
    }>;
    private sweepLinks;
    get(id: string, viewerId: bigint): Promise<ExportJobModel>;
    startCustom(opts: {
        ownerId: bigint;
        filename: string;
        windowLabel: string;
        ext: ExportExt;
    }, work: CustomJobWork): Promise<ExportJobModel>;
    take(id: string, viewerId: bigint): Promise<{
        buf: Buffer;
        filename: string;
        contentType: string;
    }>;
    private toModel;
}
