import type { AuthContextUser } from '../auth/auth.types';
import { FinanceService } from './finance.service';
import { FeeOptionModel, ProfileFeeModel, ProfileOperation, SaveProfileFeeInput } from './finance.models';
export declare class FinanceResolver {
    private readonly finance;
    constructor(finance: FinanceService);
    profileFees(countryId?: number, operation?: ProfileOperation, operations?: ProfileOperation[], isPublic?: boolean, search?: string, includeAgency?: boolean): Promise<ProfileFeeModel[]>;
    agencyProfileFees(me: AuthContextUser): Promise<ProfileFeeModel[]>;
    profileFee(id: string): Promise<ProfileFeeModel>;
    profileFeeOptions(): FeeOptionModel[];
    saveProfileFee(input: SaveProfileFeeInput, me: AuthContextUser): Promise<string>;
    deleteProfileFee(id: string, me: AuthContextUser): Promise<boolean>;
}
