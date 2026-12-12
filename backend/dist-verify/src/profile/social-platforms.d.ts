export interface SocialPlatform {
    key: string;
    label: string;
    hosts: readonly string[];
}
export declare const SOCIAL_PLATFORMS: readonly SocialPlatform[];
export declare const SOCIAL_PLATFORM_KEYS: readonly string[];
export declare function findPlatform(key: string): SocialPlatform | undefined;
export declare function normalizeSocialUrl(platform: SocialPlatform, raw: string): {
    url: string;
} | {
    error: string;
};
