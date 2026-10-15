/**
 * Pure classifiers for the analytics beacon. No I/O — unit-tested directly.
 */

/**
 * Non-human traffic. A beacon is already JS-executed (most crawlers never send
 * one), so this catches the headless/scripted remainder. Erring toward "bot"
 * is right: an analytics number people trust beats a bigger one they don't.
 */
const BOT_RE =
  /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|curl|wget|python|httpclient|okhttp|go-http|java\/|axios|node-fetch|phantom|puppeteer|playwright|selenium|scrapy/i;

export function isBot(ua: string | undefined): boolean {
  if (!ua || ua.length < 20 || ua.length > 600) return true;
  return BOT_RE.test(ua);
}

export function deviceOf(ua: string): 'mobile' | 'tablet' | 'desktop' {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua)) return 'mobile';
  return 'desktop';
}

export function browserOf(ua: string): string {
  if (/edg\//i.test(ua)) return 'Edge';
  if (/opr\/|opera/i.test(ua)) return 'Opera';
  if (/samsungbrowser/i.test(ua)) return 'Samsung Internet';
  if (/firefox|fxios/i.test(ua)) return 'Firefox';
  if (/chrome|crios/i.test(ua)) return 'Chrome';
  if (/safari/i.test(ua)) return 'Safari';
  return 'Other';
}

const SEARCH: Array<[RegExp, string]> = [
  [/(^|\.)google\./, 'Google'],
  [/(^|\.)bing\.com$/, 'Bing'],
  [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
  [/(^|\.)yandex\./, 'Yandex'],
  [/(^|\.)yahoo\./, 'Yahoo'],
  [/(^|\.)baidu\.com$/, 'Baidu'],
  [/(^|\.)ecosia\.org$/, 'Ecosia'],
  [/(^|\.)brave\.com$/, 'Brave'],
];
// GEO: the traffic AI answers send us, as its own channel.
const AI: Array<[RegExp, string]> = [
  [/(^|\.)(chatgpt\.com|chat\.openai\.com)$/, 'ChatGPT'],
  [/(^|\.)perplexity\.ai$/, 'Perplexity'],
  [/(^|\.)claude\.ai$/, 'Claude'],
  [/(^|\.)gemini\.google\.com$/, 'Gemini'],
  [/(^|\.)copilot\.microsoft\.com$/, 'Copilot'],
  [/(^|\.)you\.com$/, 'You.com'],
  [/(^|\.)phind\.com$/, 'Phind'],
];
const SOCIAL =
  /(^|\.)(facebook\.com|fb\.com|instagram\.com|t\.co|x\.com|twitter\.com|linkedin\.com|lnkd\.in|tiktok\.com|youtube\.com|reddit\.com|pinterest\.|snapchat\.com|threads\.net|wa\.me|whatsapp\.com|t\.me)$/;

export type Source = 'direct' | 'search' | 'ai' | 'social' | 'referral' | 'internal';

export interface ReferrerInfo {
  source: Source;
  host: string | null;
  engine: string | null;
  assistant: string | null;
}

export function classifyReferrer(raw: string | undefined, ownHost: string, utmSource?: string): ReferrerInfo {
  // utm_source=chatgpt.com is how ChatGPT tags outbound links — trust it first.
  const utm = (utmSource ?? '').toLowerCase().slice(0, 60);
  for (const [re, name] of AI) {
    if (utm && re.test(utm)) return { source: 'ai', host: utm, engine: null, assistant: name };
  }
  if (!raw) return { source: 'direct', host: null, engine: null, assistant: null };
  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return { source: 'direct', host: null, engine: null, assistant: null };
  }
  if (host === ownHost.replace(/^www\./, '')) {
    return { source: 'internal', host, engine: null, assistant: null };
  }
  for (const [re, name] of AI) if (re.test(host)) return { source: 'ai', host, engine: null, assistant: name };
  for (const [re, name] of SEARCH) if (re.test(host)) return { source: 'search', host, engine: name, assistant: null };
  if (SOCIAL.test(host)) return { source: 'social', host, engine: null, assistant: null };
  return { source: 'referral', host: host.slice(0, 120), engine: null, assistant: null };
}

/** UTC calendar day — the grain of every analytics table. */
export function utcDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}
