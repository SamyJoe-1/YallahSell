/** 134 — shared by the shield, the webhook controller and the verify service. */
export const LISTEN_SEC = 60;
/** The record outlives the window a little so the final result can still be read. */
export const LISTEN_KEEP_SEC = 90;
export const listenKey = (id: string): string => `int:listen:${id}`;

export type ListenError = 'token' | 'unsigned' | 'secret' | 'domain_missing' | 'domain_taken';
export interface ListenRecord {
  until: number;
  error: ListenError | null;
  verified: boolean;
}
