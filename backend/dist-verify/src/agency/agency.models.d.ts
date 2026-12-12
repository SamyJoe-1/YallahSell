export declare class AgencyProfileModel {
    userId: string;
    isAgency: boolean;
    active: boolean;
    billingOnAgency: boolean;
    logoPath: string | null;
    contactDial: string | null;
    contactPhone: string | null;
    memberCount: number;
    code: string | null;
    maxMembers: number;
}
export declare class AgencyMemberModel {
    id: string;
    name: string;
    email: string;
    phone: string | null;
}
export declare class AgencyMemberPage {
    items: AgencyMemberModel[];
    total: number;
}
export declare class AgencyAttachResult {
    changed: number;
    skipped: string[];
}
export declare class AgencyOptionModel {
    id: string;
    label: string;
}
export declare class AgencyBrandingModel {
    name: string;
    logoUrl: string | null;
}
export declare class AgencyContactModel {
    name: string;
    dial: string | null;
    phone: string | null;
}
export declare class AgencySettingsInput {
    userId: string;
    billingOnAgency: boolean;
    logoPath?: string | null;
    contactDial?: string | null;
    contactPhone?: string | null;
}
export declare class AgencyMembersInput {
    agencyId: string;
    userIds: string[];
}
