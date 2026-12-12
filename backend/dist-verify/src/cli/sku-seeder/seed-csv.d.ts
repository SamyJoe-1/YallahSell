export interface SeedRow {
    line: number;
    productId: number;
    megaStock: number;
    clickshareStock: number;
    original: string;
    clickshareSku: string;
    megaDealSku: string;
}
export declare function parseSeedCsv(text: string): SeedRow[];
export declare function decodeCsvBuffer(buf: Buffer): string;
