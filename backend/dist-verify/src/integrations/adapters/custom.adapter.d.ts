import { type CanonicalOrder } from './canonical-order';
import { type MappingDocument } from '../integration-keys';
export interface CustomAdapterConfig {
    document: MappingDocument;
    platformUrl: string | null;
}
export declare function customAdapter(body: Record<string, any>, cfg: CustomAdapterConfig): CanonicalOrder;
