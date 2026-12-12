import { AdminListArgs } from './admin.args';
import { PageInfoModel } from './admin.models';
export declare const AGENT_PASSWORD_RULE: RegExp;
export declare class AdminAgentRowModel {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    avatar?: string;
    countryCode?: string;
    accountRoleKey?: string;
    accountRoleName?: string;
    status: string;
    active: boolean;
    createdAt: string;
    createdByLabel?: string;
    isSelf: boolean;
}
export declare class AdminAgentPageModel {
    rows: AdminAgentRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminAgentsArgs extends AdminListArgs {
    status?: string;
    active?: boolean;
    roleKey?: string;
}
export declare class CreateAgentInput {
    firstName: string;
    lastName: string;
    username?: string;
    email: string;
    phone?: string;
    countryCode?: string;
    password: string;
    role?: string;
}
export declare class UpdateAgentInput {
    id: string;
    firstName: string;
    lastName: string;
    username?: string;
    email: string;
    phone?: string;
    countryCode?: string;
}
export declare class SetAgentPasswordInput {
    id: string;
    newPassword: string;
}
