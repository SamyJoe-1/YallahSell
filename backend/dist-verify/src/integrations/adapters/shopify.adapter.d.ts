import { type CanonicalOrder } from './canonical-order';
export interface ShopifyAdapterConfig {
    storefrontUrl: string | null;
}
export declare function shopifyAdapter(body: Record<string, any>, headers: Record<string, string>, cfg: ShopifyAdapterConfig): CanonicalOrder;
