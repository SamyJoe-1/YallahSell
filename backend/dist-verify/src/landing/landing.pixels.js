"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PixelError = exports.PIXEL_SPEC = exports.PIXEL_PLATFORMS = void 0;
exports.assertPixels = assertPixels;
exports.readPixels = readPixels;
exports.PIXEL_PLATFORMS = [
    'tiktok',
    'meta',
    'google_ads',
    'ga4',
    'snapchat',
    'pinterest',
    'linkedin',
];
exports.PIXEL_SPEC = {
    tiktok: {
        field: 'TikTok Pixel ID',
        pattern: /^[A-Za-z0-9]{10,32}$/,
        label: 'forbidden',
    },
    meta: {
        field: 'Meta Pixel ID',
        pattern: /^[0-9]{10,20}$/,
        label: 'forbidden',
    },
    google_ads: {
        field: 'Google Ads Conversion ID',
        pattern: /^AW-[0-9]{8,14}$/,
        label: 'required',
        labelPattern: /^[A-Za-z0-9_-]{4,64}$/,
    },
    ga4: {
        field: 'GA4 Measurement ID',
        pattern: /^G-[A-Za-z0-9]{6,16}$/,
        label: 'forbidden',
    },
    snapchat: {
        field: 'Snapchat Pixel ID',
        pattern: /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
        label: 'forbidden',
    },
    pinterest: {
        field: 'Pinterest Tag ID',
        pattern: /^[0-9]{10,20}$/,
        label: 'forbidden',
    },
    linkedin: {
        field: 'LinkedIn Insight Tag ID',
        pattern: /^[0-9]{4,12}$/,
        label: 'forbidden',
    },
};
class PixelError extends Error {
}
exports.PixelError = PixelError;
function isPlatform(v) {
    return (typeof v === 'string' && exports.PIXEL_PLATFORMS.includes(v));
}
function assertPixels(raw) {
    if (raw === null || raw === undefined)
        return [];
    if (!Array.isArray(raw)) {
        throw new PixelError('Pixels must be a list.');
    }
    if (raw.length > exports.PIXEL_PLATFORMS.length) {
        throw new PixelError('Too many pixels.');
    }
    const seen = new Set();
    const out = [];
    for (const entry of raw) {
        if (typeof entry !== 'object' || entry === null) {
            throw new PixelError('Each pixel must be an object.');
        }
        const e = entry;
        if (!isPlatform(e.platform)) {
            throw new PixelError(`Unknown ad platform: ${String(e.platform)}`);
        }
        const platform = e.platform;
        const spec = exports.PIXEL_SPEC[platform];
        if (seen.has(platform)) {
            throw new PixelError(`You have already added a ${spec.field}. One per platform.`);
        }
        seen.add(platform);
        const id = typeof e.id === 'string' ? e.id.trim() : '';
        if (!id)
            throw new PixelError(`${spec.field} is required.`);
        if (!spec.pattern.test(id)) {
            throw new PixelError(`That does not look like a ${spec.field}.`);
        }
        let label = null;
        const rawLabel = typeof e.label === 'string' ? e.label.trim() : '';
        if (spec.label === 'required') {
            if (!rawLabel) {
                throw new PixelError(`${spec.field} also needs its conversion label — the part after the "/" in Google's snippet.`);
            }
            if (!spec.labelPattern.test(rawLabel)) {
                throw new PixelError('That does not look like a conversion label.');
            }
            label = rawLabel;
        }
        else if (rawLabel) {
            throw new PixelError(`${spec.field} does not take a conversion label.`);
        }
        out.push({ platform, id, label });
    }
    return out;
}
function readPixels(raw) {
    if (!Array.isArray(raw))
        return [];
    const out = [];
    const seen = new Set();
    for (const entry of raw) {
        if (typeof entry !== 'object' || entry === null)
            continue;
        const e = entry;
        if (!isPlatform(e.platform) || seen.has(e.platform))
            continue;
        const spec = exports.PIXEL_SPEC[e.platform];
        const id = typeof e.id === 'string' ? e.id : '';
        if (!spec.pattern.test(id))
            continue;
        const label = typeof e.label === 'string' ? e.label : null;
        if (spec.label === 'required' && !(label && spec.labelPattern.test(label))) {
            continue;
        }
        seen.add(e.platform);
        out.push({ platform: e.platform, id, label: spec.label === 'required' ? label : null });
    }
    return out;
}
//# sourceMappingURL=landing.pixels.js.map