export declare function isBot(ua: string | undefined): boolean;
export declare function deviceOf(ua: string): 'mobile' | 'tablet' | 'desktop';
export declare function browserOf(ua: string): string;
export type Source = 'direct' | 'search' | 'ai' | 'social' | 'referral' | 'internal';
export interface ReferrerInfo {
    source: Source;
    host: string | null;
    engine: string | null;
    assistant: string | null;
}
export declare function classifyReferrer(raw: string | undefined, ownHost: string, utmSource?: string): ReferrerInfo;
export declare function utcDay(d?: Date): string;
