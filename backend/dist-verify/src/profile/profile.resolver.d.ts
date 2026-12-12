import type { AuthContextUser } from '../auth/auth.types';
import { ProfileService } from './profile.service';
import { SaveProfileInput, UserProfileModel } from './profile.models';
export declare class SocialPlatformOptionModel {
    key: string;
    label: string;
    hosts: string[];
}
export declare class ProfileResolver {
    private readonly profile;
    constructor(profile: ProfileService);
    myProfile(me: AuthContextUser): Promise<UserProfileModel>;
    updateMyProfile(input: SaveProfileInput, me: AuthContextUser): Promise<string>;
    userProfile(userId: string, me: AuthContextUser): Promise<UserProfileModel>;
    adminSaveUserProfile(input: SaveProfileInput, me: AuthContextUser): Promise<string>;
    socialPlatforms(): SocialPlatformOptionModel[];
}
