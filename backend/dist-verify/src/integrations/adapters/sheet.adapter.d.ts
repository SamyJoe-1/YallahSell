import { type CanonicalOrder, type IntakeSource } from './canonical-order';
import { type MappingDocument } from '../integration-keys';
export interface SheetAdapterConfig {
    columnMapping: MappingDocument;
    sheetRef: string | null;
    source: Extract<IntakeSource, 'google_sheet' | 'excel'>;
}
export declare function cellByColumn(rec: Record<string, any> | null | undefined, col: string): any;
export declare function sheetAdapter(record: Record<string, any>, cfg: SheetAdapterConfig): CanonicalOrder;
