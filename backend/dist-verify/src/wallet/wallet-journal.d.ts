import { Prisma } from '../prisma/catalog/generated';
type Tx = Prisma.TransactionClient;
export interface JournalEntry {
    event: 'order_settled' | 'order_reversed' | 'order_refunded' | 'commission' | 'store_fee' | 'status_change' | 'txn_corrected' | 'withdrawal' | 'invoice_payment' | 'reset' | 'adjustment';
    walletTxnId?: bigint | null;
    orderId?: bigint | null;
    epoch?: number | null;
    deltaSrc?: Prisma.Decimal | null;
    currencyCode?: string | null;
    note?: string | null;
    actorId?: bigint | null;
}
export declare function writeJournal(tx: Tx, userId: bigint, deltaBase: Prisma.Decimal, e: JournalEntry): Promise<void>;
export {};
