"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isBot = isBot;
exports.deviceOf = deviceOf;
exports.browserOf = browserOf;
exports.classifyReferrer = classifyReferrer;
exports.utcDay = utcDay;
const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|curl|wget|python|httpclient|okhttp|go-http|java\/|axios|node-fetch|phantom|puppeteer|playwright|selenium|scrapy/i;
function isBot(ua) {
    if (!ua || ua.length < 20 || ua.length > 600)
        return true;
    return BOT_RE.test(ua);
}
function deviceOf(ua) {
    if (/ipad|tablet|(android(?!.*mobile))/i.test(ua))
        return 'tablet';
    if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua))
        return 'mobile';
    return 'desktop';
}
function browserOf(ua) {
    if (/edg\//i.test(ua))
        return 'Edge';
    if (/opr\/|opera/i.test(ua))
        return 'Opera';
    if (/samsungbrowser/i.test(ua))
        return 'Samsung Internet';
    if (/firefox|fxios/i.test(ua))
        return 'Firefox';
    if (/chrome|crios/i.test(ua))
        return 'Chrome';
    if (/safari/i.test(ua))
        return 'Safari';
    return 'Other';
}
const SEARCH = [
    [/(^|\.)google\./, 'Google'],
    [/(^|\.)bing\.com$/, 'Bing'],
    [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
    [/(^|\.)yandex\./, 'Yandex'],
    [/(^|\.)yahoo\./, 'Yahoo'],
    [/(^|\.)baidu\.com$/, 'Baidu'],
    [/(^|\.)ecosia\.org$/, 'Ecosia'],
    [/(^|\.)brave\.com$/, 'Brave'],
];
const AI = [
    [/(^|\.)(chatgpt\.com|chat\.openai\.com)$/, 'ChatGPT'],
    [/(^|\.)perplexity\.ai$/, 'Perplexity'],
    [/(^|\.)claude\.ai$/, 'Claude'],
    [/(^|\.)gemini\.google\.com$/, 'Gemini'],
    [/(^|\.)copilot\.microsoft\.com$/, 'Copilot'],
    [/(^|\.)you\.com$/, 'You.com'],
    [/(^|\.)phind\.com$/, 'Phind'],
];
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|instagram\.com|t\.co|x\.com|twitter\.com|linkedin\.com|lnkd\.in|tiktok\.com|youtube\.com|reddit\.com|pinterest\.|snapchat\.com|threads\.net|wa\.me|whatsapp\.com|t\.me)$/;
function classifyReferrer(raw, ownHost, utmSource) {
    const utm = (utmSource ?? '').toLowerCase().slice(0, 60);
    for (const [re, name] of AI) {
        if (utm && re.test(utm))
            return { source: 'ai', host: utm, engine: null, assistant: name };
    }
    if (!raw)
        return { source: 'direct', host: null, engine: null, assistant: null };
    let host;
    try {
        host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    }
    catch {
        return { source: 'direct', host: null, engine: null, assistant: null };
    }
    if (host === ownHost.replace(/^www\./, '')) {
        return { source: 'internal', host, engine: null, assistant: null };
    }
    for (const [re, name] of AI)
        if (re.test(host))
            return { source: 'ai', host, engine: null, assistant: name };
    for (const [re, name] of SEARCH)
        if (re.test(host))
            return { source: 'search', host, engine: name, assistant: null };
    if (SOCIAL.test(host))
        return { source: 'social', host, engine: null, assistant: null };
    return { source: 'referral', host: host.slice(0, 120), engine: null, assistant: null };
}
function utcDay(d = new Date()) {
    return d.toISOString().slice(0, 10);
}
//# sourceMappingURL=blog.analytics.classify.js.map