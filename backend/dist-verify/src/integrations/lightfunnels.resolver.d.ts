import type { AuthContextUser } from '../auth/auth.types';
import { IntegrationMarket } from './integrations.models';
import { LightfunnelsService } from './lightfunnels.service';
export declare class ConnectLightfunnelsInput {
    grant: string;
    storeName: string;
    countryId: number;
    market: IntegrationMarket;
    feeProfileId: number;
    skuIds: string[];
    userId?: string;
}
export declare class LightfunnelsResolver {
    private readonly lightfunnels;
    constructor(lightfunnels: LightfunnelsService);
    connectLightfunnels(me: AuthContextUser, input: ConnectLightfunnelsInput): Promise<string>;
}
