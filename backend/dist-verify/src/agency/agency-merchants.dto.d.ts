import { AdminListArgs } from '../admin/admin.args';
export declare class AgencyMerchantsArgs extends AdminListArgs {
    active?: boolean;
}
export declare class CreateAgencyMerchantInput {
    firstName: string;
    lastName: string;
    username?: string;
    email: string;
    phone?: string;
    countryCode?: string;
    password: string;
}
export declare class UpdateAgencyMerchantInput {
    id: string;
    firstName: string;
    lastName: string;
    username?: string;
    phone?: string;
    countryCode?: string;
}
