export interface FinishedInput {
    type: string;
    status: string;
    payment: string | null;
    financeManaged: boolean;
    confirmedAt: Date | null;
    cancelledAt: Date | null;
    closedAt: Date | null;
    deliveredAt: Date | null;
    returnedAt: Date | null;
    paidAt: Date | null;
    createdAt: Date;
}
export declare function finishedAtOf(o: FinishedInput): Date | null;
