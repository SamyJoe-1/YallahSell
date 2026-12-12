import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { StoreBillingService } from './store-billing.service';
export declare class StoreBillingChargeModel {
    id: string;
    kind: string;
    plan: string;
    amount: string;
    orders: number;
    freeOrders: number;
    note: string;
    createdAt: Date;
}
export declare class StoreBillingModel {
    plan: string;
    amount: string;
    rate: string;
    nextChargeAt?: Date | null;
    startedAt?: Date | null;
    freePerDay: number;
    todayOrders: number;
    todayFree: number;
    monthFees: string;
    totalFees: string;
    charges: StoreBillingChargeModel[];
}
export declare class SetStorePlanInput {
    merchantId: string;
    plan: string;
    amount?: string;
}
export declare class StoreBillingResolver {
    private readonly billing;
    private readonly authz;
    constructor(billing: StoreBillingService, authz: AuthzService);
    storeBilling(merchantId: string | undefined, me: AuthContextUser): Promise<StoreBillingModel>;
    setStorePlan(input: SetStorePlanInput, me: AuthContextUser): Promise<boolean>;
}
