import {
  browserOf,
  classifyReferrer,
  deviceOf,
  isBot,
} from './blog.analytics.classify';
import { BlogAnalyticsService } from './blog.analytics.service';

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

describe('classifiers', () => {
  it('flags bots, headless and empty UAs', () => {
    expect(isBot(undefined)).toBe(true);
    expect(isBot('Googlebot/2.1 (+http://www.google.com/bot.html)')).toBe(true);
    expect(isBot('Mozilla/5.0 HeadlessChrome/120')).toBe(true);
    expect(isBot('python-requests/2.31.0 with some padding')).toBe(true);
    expect(isBot(CHROME)).toBe(false);
  });
  it('reads device and browser', () => {
    expect(deviceOf(IPHONE)).toBe('mobile');
    expect(deviceOf(CHROME)).toBe('desktop');
    expect(browserOf(IPHONE)).toBe('Safari');
    expect(browserOf(CHROME)).toBe('Chrome');
    expect(browserOf(CHROME + ' Edg/129.0')).toBe('Edge');
  });
  it('classifies sources incl. AI assistants (GEO)', () => {
    expect(classifyReferrer(undefined, 'yallahsell.com').source).toBe('direct');
    expect(classifyReferrer('https://www.google.com.sa/', 'yallahsell.com')).toMatchObject({ source: 'search', engine: 'Google' });
    expect(classifyReferrer('https://chatgpt.com/', 'yallahsell.com')).toMatchObject({ source: 'ai', assistant: 'ChatGPT' });
    expect(classifyReferrer(undefined, 'yallahsell.com', 'chatgpt.com')).toMatchObject({ source: 'ai' });
    expect(classifyReferrer('https://www.perplexity.ai/search', 'yallahsell.com').assistant).toBe('Perplexity');
    expect(classifyReferrer('https://t.co/abc', 'yallahsell.com').source).toBe('social');
    expect(classifyReferrer('https://yallahsell.com/blog/x', 'yallahsell.com').source).toBe('internal');
    expect(classifyReferrer('https://somesite.io/p', 'yallahsell.com')).toMatchObject({ source: 'referral', host: 'somesite.io' });
    expect(classifyReferrer('not a url', 'yallahsell.com').source).toBe('direct');
  });
});

describe('BlogAnalyticsService.parse (untrusted beacon body)', () => {
  it('accepts valid events and clamps numbers', () => {
    const ev = BlogAnalyticsService.parse(
      JSON.stringify([
        { t: 'pv', p: '12', l: 'en', r: 'https://google.com', n: 1 },
        { t: 'eng', p: '12', l: 'ar', s: 99999, d: 140 },
        { t: 'adi', k: 'post_top', c: 3 },
        { t: 'ab' },
      ]),
    );
    expect(ev).toEqual([
      { t: 'pv', p: '12', l: 'en', r: 'https://google.com', u: undefined, n: 1 },
      { t: 'eng', p: '12', l: 'ar', s: 1800, d: 100 },
      { t: 'adi', k: 'post_top', c: 3 },
        { t: 'ab' },
    ]);
  });
  it('drops garbage, unknown slots, bad locales and oversized bodies', () => {
    expect(BlogAnalyticsService.parse('{nope')).toEqual([]);
    expect(BlogAnalyticsService.parse(JSON.stringify({ t: 'pv', l: 'fr', n: 1 }))).toEqual([]);
    expect(BlogAnalyticsService.parse(JSON.stringify({ t: 'adc', k: 'evil', c: 1 }))).toEqual([]);
    expect(BlogAnalyticsService.parse(JSON.stringify({ t: 'eng', p: 'DROP TABLE', l: 'en' }))).toEqual([]);
    expect(BlogAnalyticsService.parse('x'.repeat(5000))).toEqual([]);
    expect(BlogAnalyticsService.parse(JSON.stringify(Array(50).fill({ t: 'adi', k: 'home_top', c: 0 })))).toHaveLength(10);
  });
});

describe('BlogAnalyticsService.range', () => {
  it('defaults to the last 30 days and computes the previous window', () => {
    const r = BlogAnalyticsService.range('', '');
    const span = (Date.parse(r.to) - Date.parse(r.from)) / 86400_000 + 1;
    expect(span).toBe(30);
    expect((Date.parse(r.from) - Date.parse(r.prevTo)) / 86400_000).toBe(1);
  });
  it('caps the span at 366 days and swaps nothing silently', () => {
    const r = BlogAnalyticsService.range('2000-01-01', '2026-01-10');
    expect((Date.parse(r.to) - Date.parse(r.from)) / 86400_000 + 1).toBe(366);
  });
});

describe('BlogAnalyticsService ingest + flush', () => {
  function make() {
    const exec: string[] = [];
    const db = {
      $executeRaw: jest.fn((strings: TemplateStringsArray) => {
        exec.push(strings.join('?'));
        return Promise.resolve(1);
      }),
      blogAdSlot: { findMany: jest.fn().mockResolvedValue([{ id: 7, slotKey: 'post_top' }]) },
    };
    const seen = new Set<string>();
    const cache = {
      setNx: jest.fn((k: string) => {
        if (seen.has(k)) return Promise.resolve(false);
        seen.add(k);
        return Promise.resolve(true);
      }),
      incrWindow: jest.fn().mockResolvedValue(1),
    };
    const svc = new BlogAnalyticsService(db as never, cache as never);
    return { svc, db, exec, cache };
  }
  const meta = { ip: '1.2.3.4', ua: CHROME, country: 'SA' };

  it('ignores bots entirely', async () => {
    const { svc, db } = make();
    await svc.ingest([{ t: 'pv', p: '1', l: 'en', n: 1 }], { ...meta, ua: 'Googlebot/2.1 crawler thing' });
    await svc.flush();
    expect(db.$executeRaw).not.toHaveBeenCalled();
  });

  it('dedupes uniques per day and writes additive upserts', async () => {
    const { svc, exec, cache } = make();
    await svc.ingest([{ t: 'pv', p: '1', l: 'en', n: 1 }], meta);
    await svc.ingest([{ t: 'pv', p: '1', l: 'en', n: 2 }], meta);
    await svc.ingest([{ t: 'adi', k: 'post_top', c: 0 }], meta);
    expect(cache.setNx).toHaveBeenCalledTimes(4); // site + post, twice
    await svc.flush();
    expect(exec.some((s) => s.includes('INSERT INTO blog_post_daily') && s.includes('views = views + VALUES(views)'))).toBe(true);
    expect(exec.some((s) => s.includes('INSERT INTO blog_site_daily'))).toBe(true);
    expect(exec.some((s) => s.includes('UPDATE blog_posts SET views_total'))).toBe(true);
    expect(exec.some((s) => s.includes('INSERT INTO blog_ad_daily'))).toBe(true);
  });

  it('keeps deltas when a flush fails, and retries them next tick', async () => {
    const { svc, db } = make();
    await svc.ingest([{ t: 'pv', p: '1', l: 'en', n: 1 }], meta);
    db.$executeRaw.mockRejectedValueOnce(new Error('db down'));
    await svc.flush();
    db.$executeRaw.mockClear();
    await svc.flush();
    expect(db.$executeRaw).toHaveBeenCalled();
  });
});
