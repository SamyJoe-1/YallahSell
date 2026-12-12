"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SOCIAL_PLATFORM_KEYS = exports.SOCIAL_PLATFORMS = void 0;
exports.findPlatform = findPlatform;
exports.normalizeSocialUrl = normalizeSocialUrl;
exports.SOCIAL_PLATFORMS = [
    { key: 'website', label: 'Website', hosts: [] },
    { key: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.com', 'm.facebook.com'] },
    { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'] },
    { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'] },
    { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'] },
    { key: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
    { key: 'telegram', label: 'Telegram', hosts: ['t.me', 'telegram.me', 'telegram.org'] },
    { key: 'whatsapp', label: 'WhatsApp', hosts: ['wa.me', 'whatsapp.com', 'api.whatsapp.com'] },
];
exports.SOCIAL_PLATFORM_KEYS = exports.SOCIAL_PLATFORMS.map((p) => p.key);
const BY_KEY = new Map(exports.SOCIAL_PLATFORMS.map((p) => [p.key, p]));
function findPlatform(key) {
    return BY_KEY.get(key);
}
function normalizeSocialUrl(platform, raw) {
    const trimmed = raw.trim();
    if (!trimmed)
        return { error: 'Enter a link or leave it empty.' };
    const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
    let parsed;
    try {
        parsed = new URL(candidate);
    }
    catch {
        return { error: 'That is not a valid link.' };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { error: 'Links must start with https://' };
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (platform.hosts.length > 0) {
        const ok = platform.hosts.some((h) => host === h || host.endsWith(`.${h}`));
        if (!ok) {
            return {
                error: `${platform.label} links must be on ${platform.hosts[0]}.`,
            };
        }
    }
    const url = parsed.toString();
    if (url.length > 255)
        return { error: 'That link is too long (255 max).' };
    return { url };
}
//# sourceMappingURL=social-platforms.js.map