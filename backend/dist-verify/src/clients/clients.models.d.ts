import { PageInfoModel } from '../admin/admin.models';
import { AdminListArgs, DatePreset, SortDir } from '../admin/admin.args';
import { ClientGroupRefModel } from './client-groups.models';
export declare enum ClientTab {
    all = "all",
    active = "active",
    junk = "junk",
    hidden = "hidden",
    fresh = "fresh"
}
export declare class ClientListArgs {
    page: number;
    perPage: number;
    tab: ClientTab;
    search?: string;
    datePreset: DatePreset;
    dateFrom?: string;
    dateTo?: string;
    statuses?: string[];
    merchantIds?: string[];
    productIds?: string[];
    groupIds?: string[];
    sort?: string;
    dir: SortDir;
}
export declare class ClientExportArgs extends AdminListArgs {
    tab: ClientTab;
    statuses?: string[];
    merchantIds?: string[];
    productIds?: string[];
    groupIds?: string[];
    columns?: string[];
}
export declare class ClientLastOrderModel {
    id: string;
    idLabel: string;
    type: string;
    status: string;
    createdAt: Date;
    finishedAt: Date | null;
}
export declare class ClientRowModel {
    id: string;
    name: string;
    phoneCode: string;
    phoneNational: string;
    countryId: number | null;
    createdAt: Date;
    hidden: boolean;
    total: number;
    confirmed: number;
    cancelled: number;
    delivered: number;
    returned: number;
    active: number;
    codUsd: string;
    salesUsd: string;
    codLocal: string;
    salesLocal: string;
    currencySymbol: string;
    lastOrder: ClientLastOrderModel | null;
    allOrders: number | null;
    groups: ClientGroupRefModel[];
}
export declare class ClientPageModel {
    rows: ClientRowModel[];
    pageInfo: PageInfoModel;
    indexing: boolean;
}
export declare class ClientTabCountsModel {
    all: number;
    active: number;
    junk: number;
    hidden: number;
    fresh: number;
}
export declare class ClientPartnerModel {
    id: string;
    name: string;
    username: string | null;
    avatar: string | null;
    total: number;
    confirmed: number;
    cancelled: number;
    delivered: number;
    returned: number;
    active: number;
    codUsd: string;
    salesUsd: string;
    codLocal: string;
    salesLocal: string;
    currencySymbol: string;
}
export declare class ClientOrderLineModel {
    title: string;
    titleAr: string | null;
    kind: string;
    qty: number;
}
export declare class ClientOrderModel {
    id: string;
    idLabel: string;
    type: string;
    status: string;
    createdAt: Date;
    finishedAt: Date | null;
    payable: string;
    currencySymbol: string;
    lines: ClientOrderLineModel[];
}
export declare class ClientProfileModel {
    id: string;
    name: string;
    phoneCode: string;
    phoneNational: string;
    countryId: number | null;
}
export declare enum ClientOrderOutcome {
    processing = "processing",
    cancelled = "cancelled",
    no_answer = "no_answer"
}
export declare enum ClientOrderType {
    drop_shipping = "drop_shipping",
    call_center = "call_center",
    full_operation = "full_operation"
}
export declare class CreateClientOrderInput {
    clientId: string;
    merchantId: string;
    type: ClientOrderType;
    profileId?: number;
    agentId?: string;
    outcome: ClientOrderOutcome;
    cancelReasonId?: number;
}
export declare class ClientOrderCreatedModel {
    orderId: string;
    status: string;
}
export declare class ClientOrderDefaultsModel {
    merchantId: string | null;
    merchantName: string | null;
    type: ClientOrderType | null;
    profileId: number | null;
    countryId: number | null;
}
export declare class CreateClientInput {
    name: string;
    phone: string;
    countryId: number;
    cityId?: string;
    areaId?: string;
    address?: string;
    note?: string;
}
export declare class ImportClientRowInput {
    row: number;
    name: string;
    phone: string;
    country: string;
    city?: string;
    area?: string;
    address?: string;
    note?: string;
}
export declare class ImportClientsInput {
    rows: ImportClientRowInput[];
}
export declare class ImportClientRowResultModel {
    row: number;
    status: string;
    reason: string | null;
    detail: string | null;
    clientId: string | null;
}
export declare class ImportClientsResultModel {
    created: number;
    skipped: number;
    failed: number;
    rows: ImportClientRowResultModel[];
}
