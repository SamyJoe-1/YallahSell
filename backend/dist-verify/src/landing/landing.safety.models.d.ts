import { PageInfoModel } from '../admin/admin.models';
export declare const ABUSE_REASONS: readonly ["phishing", "counterfeit", "scam", "illegal", "other"];
export type AbuseReason = (typeof ABUSE_REASONS)[number];
export declare class BlockedPhoneModel {
    id: string;
    merchantId?: string | null;
    phone: string;
    reason?: string | null;
    createdAt: string;
}
export declare class BlockedPhoneListModel {
    rows: BlockedPhoneModel[];
    pageInfo: PageInfoModel;
}
export declare class BlockedPhoneArgs {
    merchantId?: string;
    platform: boolean;
    search?: string;
    page: number;
    perPage: number;
}
export declare class BlockPhoneInput {
    merchantId?: string;
    platform: boolean;
    phoneCode: string;
    phone: string;
    reason?: string;
}
export declare class AbuseBlockModel {
    id: string;
    kind: string;
    value: string;
    mode: string;
    reason: string;
    strike: number;
    until?: string | null;
    merchantId?: string | null;
    createdAt: string;
}
export declare class AbuseBlockListModel {
    rows: AbuseBlockModel[];
    pageInfo: PageInfoModel;
}
export declare class AbuseBlockArgs {
    merchantId?: string;
    all: boolean;
    page: number;
    perPage: number;
}
