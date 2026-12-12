export declare class ProfileSocialModel {
    platform: string;
    label: string;
    url: string;
}
export declare class UserProfileModel {
    id: string;
    username: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    avatar?: string;
    banner?: string;
    countryCode?: string;
    timezone?: string;
    storeName?: string;
    status: string;
    emailVerified: boolean;
    phoneVerified: boolean;
    twoFactorEmail: boolean;
    roleNames: string[];
    socials: ProfileSocialModel[];
    createdAt: string;
    isSelf: boolean;
    canEdit: boolean;
    canEditIdentity: boolean;
}
export declare class ProfileSocialInput {
    platform: string;
    url: string;
}
export declare class SaveProfileInput {
    userId?: string;
    firstName: string;
    lastName: string;
    phone?: string;
    phoneDialCode?: string;
    avatar?: string;
    banner?: string;
    countryCode?: string;
    timezone?: string;
    storeName?: string;
    username?: string;
    email?: string;
    twoFactorEmail?: boolean;
    socials?: ProfileSocialInput[];
}
