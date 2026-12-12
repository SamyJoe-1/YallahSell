export declare const KEY_RE: RegExp;
export declare function generateKey(secret: string): string;
export declare function hashKey(key: string): string;
export declare function checksumValid(key: string, secret: string): boolean;
export declare function safeEqual(a: string, b: string): boolean;
