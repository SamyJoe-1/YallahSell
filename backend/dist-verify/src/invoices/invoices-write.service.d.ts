import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WalletWriteService } from '../wallet/wallet-write.service';
import { WalletService } from '../wallet/wallet.service';
import { InvoicesService } from './invoices.service';
import { BankAccountInput, DecideInvoicePaymentInput, EditInvoicePaymentInput, RecordInvoicePaymentInput, RequestInvoicePaymentInput } from './invoices.models';
type Direction = 'invoice' | 'withdrawal';
export declare class InvoicesWriteService {
    private readonly db;
    private readonly cache;
    private readonly activity;
    private readonly notifications;
    private readonly wallet;
    private readonly walletRead;
    private readonly invoices;
    constructor(db: CatalogPrismaService, cache: CacheService, activity: ActivityService, notifications: NotificationsService, wallet: WalletWriteService, walletRead: WalletService, invoices: InvoicesService);
    recordPayment(input: RecordInvoicePaymentInput, actorId: bigint): Promise<bigint>;
    requestPayment(input: RequestInvoicePaymentInput, merchantId: bigint, direction: Direction): Promise<bigint>;
    decide(input: DecideInvoicePaymentInput, actorId: bigint): Promise<bigint>;
    resetAllWallets(actorId: bigint): Promise<{
        affected: number;
    }>;
    private resetUserWalletInTx;
    resetOneWallet(userId: bigint, actorId: bigint): Promise<boolean>;
    private directionFor;
    saveBankAccount(input: BankAccountInput, effectiveUserId: bigint, actorId: bigint): Promise<bigint>;
    deleteBankAccount(id: bigint, effectiveUserId: bigint | null, actorId: bigint): Promise<boolean>;
    setPrimary(id: bigint, effectiveUserId: bigint | null, actorId: bigint): Promise<boolean>;
    private promotePrimary;
    private prepare;
    private commitApproved;
    private commitApprovedTx;
    editPayment(input: EditInvoicePaymentInput, actorId: bigint): Promise<bigint>;
    private afterApproved;
    private parseId;
}
export {};
