import type { AuthContextUser } from '../auth/auth.types';
import { IntegrationMarket } from './integrations.models';
import { ShopifyAppService } from './shopify-app.service';
export declare class ConnectShopifyAppInput {
    grant: string;
    storeName: string;
    countryId: number;
    market: IntegrationMarket;
    feeProfileId: number;
    skuIds: string[];
}
export declare class ShopifyAppResolver {
    private readonly shopify;
    constructor(shopify: ShopifyAppService);
    connectShopifyApp(me: AuthContextUser, input: ConnectShopifyAppInput): Promise<string>;
}
