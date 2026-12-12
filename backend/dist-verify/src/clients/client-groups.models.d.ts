import { PageInfoModel } from '../admin/admin.models';
export declare class ClientGroupListArgs {
    page: number;
    perPage: number;
    search?: string;
}
export declare class ClientGroupRefModel {
    id: number;
    name: string;
}
export declare class ClientGroupAgentModel {
    id: string;
    name: string;
}
export declare class ClientGroupRowModel {
    id: number;
    name: string;
    createdAt: Date;
    clients: number;
    total: number;
    confirmed: number;
    cancelled: number;
    delivered: number;
    returned: number;
    active: number;
    cod: string;
    sales: string;
    currencySymbol: string;
    agents: ClientGroupAgentModel[];
}
export declare class ClientGroupPageModel {
    rows: ClientGroupRowModel[];
    pageInfo: PageInfoModel;
}
export declare class SaveClientGroupInput {
    name: string;
}
export declare enum ClientGroupMode {
    add = "add",
    remove = "remove"
}
export declare class SetClientGroupsInput {
    clientIds: string[];
    groupIds: number[];
    mode: ClientGroupMode;
}
