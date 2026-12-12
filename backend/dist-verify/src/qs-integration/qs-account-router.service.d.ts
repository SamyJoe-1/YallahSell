import { QsAccountService } from './qs-account.service';
import { QsGateway } from './qs-gateway.service';
export type AccountAttempt<T> = {
    kind: 'hit';
    value: T;
} | {
    kind: 'miss';
    reason: string;
    down?: boolean;
};
export type FirstHit<T> = {
    ok: true;
    accountId: number;
    value: T;
} | {
    ok: false;
    misses: Array<{
        accountId: number;
        reason: string;
        down: boolean;
    }>;
};
export type StockPick = {
    ok: true;
    accountId: number;
} | {
    ok: false;
    kind: 'out_of_stock' | 'unavailable';
    message: string;
};
export declare class QsAccountRouter {
    private readonly accounts;
    private readonly gateway;
    constructor(accounts: QsAccountService, gateway: QsGateway);
    firstHit<T>(accountIds: number[], attempt: (accountId: number) => Promise<AccountAttempt<T>>): Promise<FirstHit<T>>;
    accountsFor(countryCode: string, preferred?: number | null): Promise<number[]>;
    resolveQuantities(accountIds: number[], skus: string[]): Promise<Map<string, {
        found: true;
        accountId: number;
        available: number;
    } | {
        found: false;
        down: boolean;
        message: string;
    }>>;
    stockPicker(skus: string[]): {
        pick: (accountIds: number[], need: Map<string, number>) => Promise<StockPick>;
    };
}
