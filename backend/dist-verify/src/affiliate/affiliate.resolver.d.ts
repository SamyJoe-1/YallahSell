import type { AuthContextUser } from '../auth/auth.types';
import { AffiliateService } from './affiliate.service';
import { AffiliateProfileModel, AffiliateSetRatesInput } from './affiliate.models';
export declare class AffiliateResolver {
    private readonly affiliate;
    constructor(affiliate: AffiliateService);
    affiliateProfile(userId: string): Promise<AffiliateProfileModel>;
    affiliateGenerateCode(userId: string, code: string, me: AuthContextUser): Promise<string>;
    affiliateSetRates(input: AffiliateSetRatesInput, me: AuthContextUser): Promise<number>;
}
