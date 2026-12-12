import type { AuthContextUser } from '../auth/auth.types';
import { MarginProfileService } from './margin-profile.service';
import { MarginProfileModel, SaveMarginProfileInput } from './margin-profile.models';
export declare class MarginProfileResolver {
    private readonly profiles;
    constructor(profiles: MarginProfileService);
    marginProfiles(countryId?: number, search?: string): Promise<MarginProfileModel[]>;
    marginProfile(id: string): Promise<MarginProfileModel>;
    agencyMarginProfiles(me: AuthContextUser): Promise<MarginProfileModel[]>;
    saveMarginProfile(input: SaveMarginProfileInput, me: AuthContextUser): Promise<string>;
    deleteMarginProfile(id: string, me: AuthContextUser): Promise<boolean>;
}
