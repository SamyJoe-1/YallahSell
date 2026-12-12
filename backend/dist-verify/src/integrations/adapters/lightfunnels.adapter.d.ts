import { type CanonicalOrder } from './canonical-order';
export interface LightfunnelsAdapterConfig {
    storefrontUrl: string | null;
}
export declare function lightfunnelsOrderNode(body: Record<string, any>): Record<string, any>;
export declare function lightfunnelsAdapter(body: Record<string, any>, cfg: LightfunnelsAdapterConfig): CanonicalOrder;
