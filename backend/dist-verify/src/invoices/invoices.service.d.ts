import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { BankAccountListArgs, BankAccountOptionModel, BankAccountPageModel, InvoiceListArgs, InvoicePaymentListArgs, InvoicePaymentModel, InvoicePaymentPageModel, MerchantInvoicePageModel, MyInvoiceModel } from './invoices.models';
export interface InvoiceCurrency {
    currency: string;
    blendedRate: Prisma.Decimal;
}
export declare class InvoicesService {
    private readonly db;
    private readonly cache;
    private readonly authz;
    private static readonly LIST_TTL;
    private static readonly NS;
    constructor(db: CatalogPrismaService, cache: CacheService, authz: AuthzService);
    resolveCurrencies(userIds: bigint[]): Promise<Map<string, InvoiceCurrency>>;
    merchantInvoices(args: InvoiceListArgs, viewerId: bigint, agency?: {
        ids: bigint[];
        token: string;
    } | null): Promise<MerchantInvoicePageModel>;
    myInvoice(userId: bigint): Promise<MyInvoiceModel | null>;
    myWithdrawable(userId: bigint): Promise<MyInvoiceModel | null>;
    private myStanding;
    paymentHistory(args: InvoicePaymentListArgs, viewer: {
        id: bigint;
        canViewAll: boolean;
    }): Promise<InvoicePaymentPageModel>;
    bankAccounts(args: BankAccountListArgs, viewer: {
        id: bigint;
        canManageAll: boolean;
        agencyIds?: bigint[] | null;
    }): Promise<BankAccountPageModel>;
    bankAccountOptions(forUserId: bigint): Promise<BankAccountOptionModel[]>;
    invalidateLists(): Promise<void>;
    private toPaymentRow;
    private toBankRow;
    private labelsFor;
    private primaryBanksFor;
    paymentById(id: bigint, viewer: {
        id: bigint;
        canViewAll: boolean;
    }): Promise<InvoicePaymentModel>;
}
