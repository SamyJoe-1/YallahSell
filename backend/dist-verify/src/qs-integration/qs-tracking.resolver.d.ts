import { MerchantScopeService } from '../scope/merchant-scope.service';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { ShipmentTrackingModel } from './qs-integration.models';
import { QsTrackingService } from './qs-tracking.service';
export declare class ShipmentTrackingResolver {
    private readonly tracking;
    private readonly authz;
    private readonly scope;
    constructor(tracking: QsTrackingService, authz: AuthzService, scope: MerchantScopeService);
    private viewer;
    shipmentTracking(me: AuthContextUser, awb?: string, orderId?: string): Promise<ShipmentTrackingModel>;
    setOrderAwb(orderId: string, awb: string, me: AuthContextUser): Promise<string>;
    refreshShipmentTracking(awb: string, me: AuthContextUser): Promise<ShipmentTrackingModel>;
}
