import { type CanonicalOrder } from './canonical-order';
export interface SallaAdapterConfig {
    storefrontUrl: string | null;
}
export declare function sallaOrderData(body: Record<string, any>): Record<string, any>;
export declare function sallaAdapter(body: Record<string, any>, cfg: SallaAdapterConfig): CanonicalOrder;
