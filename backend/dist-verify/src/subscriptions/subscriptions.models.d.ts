import { PageInfoModel } from '../admin/admin.models';
export declare class SubscriptionChargeModel {
    id: string;
    subscriptionId: string;
    periodFrom: string;
    periodTo: string;
    amountSrc: string;
    currencyCode: string;
    amountBase: string;
    status: string;
    payNote: string | null;
    proofPath: string | null;
    submittedAt: string | null;
    decisionNote: string | null;
    decidedAt: string | null;
}
export declare class AgencySubscriptionModel {
    id: string;
    agencyId: string;
    agencyLabel: string | null;
    label: string;
    period: string;
    amountSrc: string;
    currencyCode: string;
    countryId: number;
    amountBase: string;
    startsAt: string;
    expiresAt: string;
    status: string;
    daysLeft: number;
    expired: boolean;
    canPay: boolean;
    openCharge: SubscriptionChargeModel | null;
    closeNote: string | null;
}
export declare class AgencySubscriptionPage {
    rows: AgencySubscriptionModel[];
    pageInfo: PageInfoModel;
}
export declare class SubscriptionChargePage {
    rows: SubscriptionChargeModel[];
    total: number;
}
export declare class AgencySubscriptionsArgs {
    page: number;
    perPage: number;
    agencyId?: string;
    status?: string;
    expiring?: boolean;
    awaitingDecision?: boolean;
}
export declare class SaveAgencySubscriptionInput {
    id?: string;
    agencyId: string;
    label: string;
    period: string;
    amountSrc: string;
    countryId: number;
    startsAt: string;
    expiresAt?: string | null;
}
export declare class DecideSubscriptionChargeInput {
    chargeId: string;
    approve: boolean;
    note?: string | null;
    newExpiresAt?: string | null;
}
export declare class SubmitSubscriptionPaymentInput {
    note?: string | null;
    proofPath?: string | null;
}
