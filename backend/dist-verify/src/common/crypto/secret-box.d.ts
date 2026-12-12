export declare class SecretBoxError extends Error {
}
export declare function secretBoxReady(): boolean;
export declare function seal(plaintext: string): Buffer;
export declare function open(sealed: Buffer | Uint8Array | null | undefined): string;
export declare function openOrNull(sealed: Buffer | Uint8Array | null | undefined): string | null;
export declare function deriveSecret(label: string): string;
