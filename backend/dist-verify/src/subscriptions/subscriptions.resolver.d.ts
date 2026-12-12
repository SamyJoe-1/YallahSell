import type { AuthContextUser } from '../auth/auth.types';
import { SubscriptionsService } from './subscriptions.service';
import { AgencySubscriptionModel, AgencySubscriptionPage, AgencySubscriptionsArgs, DecideSubscriptionChargeInput, SaveAgencySubscriptionInput, SubmitSubscriptionPaymentInput, SubscriptionChargeModel, SubscriptionChargePage } from './subscriptions.models';
export declare class SubscriptionsResolver {
    private readonly subs;
    constructor(subs: SubscriptionsService);
    agencySubscriptions(args: AgencySubscriptionsArgs): Promise<AgencySubscriptionPage>;
    agencySubscriptionHistory(subscriptionId: string, page: number, perPage: number): Promise<SubscriptionChargePage>;
    saveAgencySubscription(input: SaveAgencySubscriptionInput, me: AuthContextUser): Promise<string>;
    closeAgencySubscription(id: string, note: string | null, me: AuthContextUser): Promise<boolean>;
    decideSubscriptionCharge(input: DecideSubscriptionChargeInput, me: AuthContextUser): Promise<SubscriptionChargeModel>;
    recordSubscriptionPayment(subscriptionId: string, note: string | null, newExpiresAt: string | null, me: AuthContextUser): Promise<boolean>;
    mySubscription(me: AuthContextUser): Promise<AgencySubscriptionModel | null>;
    mySubscriptionHistory(page: number, perPage: number, me: AuthContextUser): Promise<SubscriptionChargePage>;
    submitSubscriptionPayment(input: SubmitSubscriptionPaymentInput, me: AuthContextUser): Promise<SubscriptionChargeModel>;
}
