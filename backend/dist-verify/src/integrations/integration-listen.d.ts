export declare const LISTEN_SEC = 60;
export declare const LISTEN_KEEP_SEC = 90;
export declare const listenKey: (id: string) => string;
export type ListenError = 'token' | 'unsigned' | 'secret' | 'domain_missing' | 'domain_taken';
export interface ListenRecord {
    until: number;
    error: ListenError | null;
    verified: boolean;
}
