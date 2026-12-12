import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';
export declare enum InvoicePaymentStatusGql {
    pending = "pending",
    approved = "approved",
    rejected = "rejected"
}
export declare enum InvoicePaymentSourceGql {
    admin = "admin",
    merchant = "merchant"
}
export declare enum InvoiceDecision {
    approve = "approve",
    reject = "reject"
}
export declare enum InvoiceDirectionGql {
    invoice = "invoice",
    withdrawal = "withdrawal"
}
export declare class InvoicePaymentModel {
    id: string;
    userId: string;
    userLabel: string | null;
    direction: InvoiceDirectionGql;
    bankAccountId: string | null;
    bankLabel: string | null;
    amountSrc: string;
    currencyCode: string;
    amountBase: string;
    proofUrl: string | null;
    status: InvoicePaymentStatusGql;
    source: InvoicePaymentSourceGql;
    note: string | null;
    decidedByLabel: string | null;
    decidedAt: Date | null;
    createdAt: Date;
}
export declare class MerchantInvoiceModel {
    userId: string;
    userLabel: string | null;
    direction: InvoiceDirectionGql;
    bankAccountId: string | null;
    bankLabel: string | null;
    amountSrc: string;
    currencyCode: string;
    amountBase: string;
    balanceBase: string;
    openRequest: InvoicePaymentModel | null;
}
export declare class MyInvoiceModel {
    direction: InvoiceDirectionGql;
    amountSrc: string;
    currencyCode: string;
    amountBase: string;
    blendedRate?: string | null;
    openRequest: InvoicePaymentModel | null;
}
export declare class BankFieldModel {
    key: string;
    value: string;
}
export declare class BankFieldInput {
    key: string;
    value: string;
}
export declare class BankAccountModel {
    id: string;
    userId: string;
    userLabel: string | null;
    bankName: string;
    fields: BankFieldModel[];
    holderName: string | null;
    countryName: string | null;
    countryCode: string | null;
    isPrimary: boolean;
    createdAt: Date;
}
export declare class BankAccountOptionModel {
    id: string;
    label: string;
    isPrimary: boolean;
}
export declare class MerchantInvoicePageModel {
    rows: MerchantInvoiceModel[];
    pageInfo: PageInfoModel;
}
export declare class InvoicePaymentPageModel {
    rows: InvoicePaymentModel[];
    pageInfo: PageInfoModel;
}
export declare class BankAccountPageModel {
    rows: BankAccountModel[];
    pageInfo: PageInfoModel;
}
export declare class InvoiceListArgs extends AdminListArgs {
}
export declare class InvoicePaymentListArgs extends AdminListArgs {
    userId?: string;
    status?: InvoicePaymentStatusGql;
    direction?: InvoiceDirectionGql;
}
export declare class BankAccountListArgs extends AdminListArgs {
    userId?: string;
}
export declare class RecordInvoicePaymentInput {
    userId: string;
    amountSrc: string;
    bankAccountId?: string;
    proofPath?: string;
    note?: string;
}
export declare class RequestInvoicePaymentInput {
    amountSrc: string;
    bankAccountId?: string;
    proofPath?: string | null;
    note?: string;
}
export declare class DecideInvoicePaymentInput {
    id: string;
    decision: InvoiceDecision;
    note?: string;
    proofPath?: string | null;
}
export declare class EditInvoicePaymentInput {
    id: string;
    amountSrc: string;
    direction?: string | null;
    bankAccountId?: string | null;
    proofPath?: string | null;
    note?: string | null;
    reason: string;
}
export declare class BankAccountInput {
    id?: string;
    userId?: string;
    bankName: string;
    fields: BankFieldInput[];
    holderName?: string;
    countryCode?: string | null;
    isPrimary: boolean;
}
