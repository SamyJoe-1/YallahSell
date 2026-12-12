import { OrderTypeGql } from './orders.models';
export declare class CreateOrderInputGql {
    type: OrderTypeGql;
    merchantId: string;
    countryId: number;
    feeProfileId?: number;
    dropProfileId?: number;
    clientName: string;
    phoneCode: string;
    phone: string;
    cityId?: string;
    areaId?: string;
    lat?: string;
    lng?: string;
    address?: string;
    nationalAddress?: string;
}
export declare class CreatedOrderModel {
    id: string;
}
export declare class OrderFeeProfileOptionModel {
    id: number;
    name: string;
    isPublic: boolean;
    inventory: boolean;
    payment: boolean;
}
export declare class OrderFeeProfileScopeModel {
    id: number;
    countryId: number;
    operation: string;
    coldName?: string;
}
export declare class OrderImportScopeInput {
    type: OrderTypeGql;
    merchantId: string;
    countryId: number;
    feeProfileId?: number;
    dropProfileId?: number;
}
export declare class OrderPlanRowInput {
    row: number;
    mobile: string;
    reference?: string;
}
export declare class PlanOrderImportInput {
    scope: OrderImportScopeInput;
    rows: OrderPlanRowInput[];
}
export declare class OrderPlanRowModel {
    row: number;
    groupKey: string;
    phoneE164: string | null;
    error: string | null;
}
export declare class OrderPlanModel {
    totalRows: number;
    groupCount: number;
    rows: OrderPlanRowModel[];
}
export declare class OrderImportRowInput {
    row: number;
    product: string;
    name: string;
    mobile: string;
    address: string;
    quantity: string;
    codAmount: string;
    reference?: string;
    city?: string;
    area?: string;
    note?: string;
    lat?: string;
    lng?: string;
    nationalAddress?: string;
}
export declare class OrderImportGroupInput {
    key: string;
    rows: OrderImportRowInput[];
}
export declare class ImportOrdersInput {
    scope: OrderImportScopeInput;
    groups: OrderImportGroupInput[];
    seenPhones?: string[];
}
export declare class OrderImportOutcomeModel {
    row: number;
    groupKey: string;
    ok: boolean;
    reason: string | null;
    message: string | null;
    orderId: string | null;
    clientName: string;
    phone: string;
    products: string;
}
export declare class OrderImportResultModel {
    created: number;
    skipped: number;
    outcomes: OrderImportOutcomeModel[];
    importedPhones: string[];
}
export declare class OrderImportColumnModel {
    key: string;
    label: string;
    required: boolean;
    hint: string;
    aliases: string[];
}
