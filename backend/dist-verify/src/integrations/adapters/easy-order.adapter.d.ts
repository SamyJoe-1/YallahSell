import { type CanonicalOrder } from './canonical-order';
export interface EasyOrderAdapterConfig {
    storefrontUrl: string | null;
}
export declare function easyOrderAdapter(body: Record<string, any>, cfg: EasyOrderAdapterConfig): CanonicalOrder;
