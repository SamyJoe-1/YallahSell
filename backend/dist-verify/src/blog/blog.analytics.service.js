"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var BlogAnalyticsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogAnalyticsService = void 0;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const blog_prisma_service_1 = require("../prisma/blog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const generated_1 = require("../prisma/blog/generated");
const blog_constants_1 = require("./blog.constants");
const blog_analytics_classify_1 = require("./blog.analytics.classify");
const emptyPost = () => ({
    views: 0, uniques: 0, readCount: 0, readSeconds: 0, readSamples: 0, d25: 0, d50: 0, d75: 0, d100: 0,
});
const SLOT_SET = new Set(blog_constants_1.BLOG_AD_SLOT_KEYS);
let BlogAnalyticsService = class BlogAnalyticsService {
    static { BlogAnalyticsService_1 = this; }
    db;
    cache;
    logger = new common_1.Logger(BlogAnalyticsService_1.name);
    static FLUSH_MS = 10_000;
    post = new Map();
    site = new Map();
    dims = new Map();
    ads = new Map();
    timer;
    flushing = false;
    ownHost = (process.env.BLOG_PUBLIC_HOST ?? 'yallahsell.com').toLowerCase();
    salt = process.env.BLOG_ANALYTICS_SALT ?? process.env.JWT_ACCESS_SECRET ?? 'blog';
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.flush(), BlogAnalyticsService_1.FLUSH_MS);
        this.timer.unref();
    }
    async onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
        await this.flush();
    }
    static parse(body) {
        let raw = body;
        if (typeof body === 'string') {
            if (body.length > 4096)
                return [];
            try {
                raw = JSON.parse(body);
            }
            catch {
                return [];
            }
        }
        const list = Array.isArray(raw) ? raw.slice(0, 10) : [raw];
        const out = [];
        const postId = (v) => typeof v === 'string' && /^\d{1,19}$/.test(v) ? v : null;
        const clamp = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), lo), hi) : lo;
        for (const e of list) {
            if (!e || typeof e !== 'object')
                continue;
            if (e.t === 'pv' && (0, blog_constants_1.isBlogLocale)(e.l)) {
                out.push({
                    t: 'pv',
                    p: postId(e.p),
                    l: e.l,
                    r: typeof e.r === 'string' ? e.r.slice(0, 500) : undefined,
                    u: typeof e.u === 'string' ? e.u.slice(0, 60) : undefined,
                    n: clamp(e.n, 1, 1000),
                });
            }
            else if (e.t === 'eng' && (0, blog_constants_1.isBlogLocale)(e.l) && postId(e.p)) {
                out.push({ t: 'eng', p: postId(e.p), l: e.l, s: clamp(e.s, 0, 1800), d: clamp(e.d, 0, 100) });
            }
            else if (e.t === 'ab') {
                out.push({ t: 'ab' });
            }
            else if ((e.t === 'adi' || e.t === 'adc') && typeof e.k === 'string' && SLOT_SET.has(e.k)) {
                out.push({ t: e.t, k: e.k, c: clamp(e.c, 0, 4_000_000_000) });
            }
        }
        return out;
    }
    async ingest(events, meta) {
        if (!events.length || (0, blog_analytics_classify_1.isBot)(meta.ua))
            return;
        const ua = meta.ua;
        const day = (0, blog_analytics_classify_1.utcDay)();
        const visitor = (0, node_crypto_1.createHash)('sha256')
            .update(`${day}|${this.salt}|${meta.ip ?? ''}|${ua}`)
            .digest('hex')
            .slice(0, 20);
        for (const e of events) {
            if (e.t === 'pv')
                await this.pageview(e, day, visitor, ua, meta.country);
            else if (e.t === 'eng')
                this.engagement(e, day);
            else if (e.t === 'ab') {
                if (await this.cache.setNx(`blog:ab:${day}:${visitor}`, '1', 2 * 86400))
                    this.siteAgg(day).adblock++;
            }
            else {
                const k = `${day}|${e.k}|${e.c}`;
                const a = this.ads.get(k) ?? { imp: 0, clk: 0 };
                if (e.t === 'adi')
                    a.imp++;
                else
                    a.clk++;
                this.ads.set(k, a);
            }
        }
    }
    siteAgg(day) {
        let s = this.site.get(day);
        if (!s) {
            s = { ...emptyPost(), sessions: 0, engaged: 0, adblock: 0 };
            this.site.set(day, s);
        }
        return s;
    }
    dim(day, dim, value) {
        if (!value)
            return;
        const k = `${day}|${dim}|${value.slice(0, 120)}`;
        this.dims.set(k, (this.dims.get(k) ?? 0) + 1);
    }
    async pageview(e, day, visitor, ua, country) {
        const s = this.siteAgg(day);
        s.views++;
        if (e.n === 1)
            s.sessions++;
        if (e.n === 2)
            s.engaged++;
        if (await this.cache.setNx(`blog:uv:${day}:${visitor}`, '1', 2 * 86400))
            s.uniques++;
        if (e.p) {
            const k = `${day}|${e.p}|${e.l}`;
            const p = this.post.get(k) ?? emptyPost();
            p.views++;
            if (await this.cache.setNx(`blog:uv:${day}:${e.p}:${visitor}`, '1', 2 * 86400))
                p.uniques++;
            this.post.set(k, p);
        }
        if (e.n === 1) {
            const ref = (0, blog_analytics_classify_1.classifyReferrer)(e.r, this.ownHost, e.u);
            this.dim(day, 'source', ref.source);
            if (ref.source === 'referral' || ref.source === 'social')
                this.dim(day, 'referrer', ref.host);
            if (ref.engine)
                this.dim(day, 'search', ref.engine);
            if (ref.assistant)
                this.dim(day, 'ai', ref.assistant);
        }
        this.dim(day, 'country', country && /^[A-Z]{2}$/.test(country) ? country : 'XX');
        this.dim(day, 'device', (0, blog_analytics_classify_1.deviceOf)(ua));
        this.dim(day, 'browser', (0, blog_analytics_classify_1.browserOf)(ua));
        this.dim(day, 'locale', e.l);
        const minute = Math.floor(Date.now() / 60_000);
        void this.cache.incrWindow(`blog:rt:${minute}`, 31 * 60);
    }
    engagement(e, day) {
        const k = `${day}|${e.p}|${e.l}`;
        const p = this.post.get(k) ?? emptyPost();
        const s = this.siteAgg(day);
        for (const a of [p, s]) {
            if (e.s > 0) {
                a.readSeconds += e.s;
                a.readSamples++;
            }
            if (e.d >= 25)
                a.d25++;
            if (e.d >= 50)
                a.d50++;
            if (e.d >= 75) {
                a.d75++;
                a.readCount++;
            }
            if (e.d >= 100)
                a.d100++;
        }
        this.post.set(k, p);
    }
    async flush() {
        if (this.flushing)
            return;
        if (!this.post.size && !this.site.size && !this.dims.size && !this.ads.size)
            return;
        this.flushing = true;
        const post = this.post;
        const site = this.site;
        const dims = this.dims;
        const ads = this.ads;
        this.post = new Map();
        this.site = new Map();
        this.dims = new Map();
        this.ads = new Map();
        try {
            await this.writePost(post);
            await this.writeSite(site);
            await this.writeDims(dims);
            await this.writeAds(ads);
        }
        catch (err) {
            this.merge(post, site, dims, ads);
            this.logger.error(`Blog analytics flush failed, will retry: ${err.message}`);
        }
        finally {
            this.flushing = false;
        }
    }
    merge(post, site, dims, ads) {
        const add = (into, from) => {
            for (const k of Object.keys(from)) {
                into[k] += from[k];
            }
        };
        for (const [k, v] of post) {
            const cur = this.post.get(k);
            if (cur)
                add(cur, v);
            else
                this.post.set(k, v);
        }
        for (const [k, v] of site) {
            const cur = this.site.get(k);
            if (cur)
                add(cur, v);
            else
                this.site.set(k, v);
        }
        for (const [k, v] of dims)
            this.dims.set(k, (this.dims.get(k) ?? 0) + v);
        for (const [k, v] of ads) {
            const cur = this.ads.get(k);
            if (cur)
                add(cur, v);
            else
                this.ads.set(k, v);
        }
    }
    static chunks(arr, n = 500) {
        const out = [];
        for (let i = 0; i < arr.length; i += n)
            out.push(arr.slice(i, i + n));
        return out;
    }
    async writePost(post) {
        const rows = [...post.entries()];
        for (const chunk of BlogAnalyticsService_1.chunks(rows)) {
            const values = chunk.map(([k, a]) => {
                const [day, pid, locale] = k.split('|');
                return generated_1.Prisma.sql `(${day}, ${BigInt(pid)}, ${locale}, ${a.views}, ${a.uniques}, ${a.readCount}, ${a.readSeconds}, ${a.readSamples}, ${a.d25}, ${a.d50}, ${a.d75}, ${a.d100})`;
            });
            await this.db.$executeRaw `
        INSERT INTO blog_post_daily
          (day, post_id, locale, views, uniques, read_count, read_seconds, read_samples, depth_25, depth_50, depth_75, depth_100)
        VALUES ${generated_1.Prisma.join(values)}
        ON DUPLICATE KEY UPDATE
          views = views + VALUES(views), uniques = uniques + VALUES(uniques),
          read_count = read_count + VALUES(read_count), read_seconds = read_seconds + VALUES(read_seconds),
          read_samples = read_samples + VALUES(read_samples), depth_25 = depth_25 + VALUES(depth_25),
          depth_50 = depth_50 + VALUES(depth_50), depth_75 = depth_75 + VALUES(depth_75),
          depth_100 = depth_100 + VALUES(depth_100)`;
        }
        const perPost = new Map();
        for (const [k, a] of rows) {
            const pid = k.split('|')[1];
            if (a.views)
                perPost.set(pid, (perPost.get(pid) ?? 0) + a.views);
        }
        for (const chunk of BlogAnalyticsService_1.chunks([...perPost.entries()])) {
            const cases = chunk.map(([pid, n]) => generated_1.Prisma.sql `WHEN ${BigInt(pid)} THEN ${n}`);
            const ids = chunk.map(([pid]) => BigInt(pid));
            await this.db.$executeRaw `
        UPDATE blog_posts SET views_total = views_total + (CASE id ${generated_1.Prisma.join(cases, ' ')} ELSE 0 END)
        WHERE id IN (${generated_1.Prisma.join(ids)})`;
        }
    }
    async writeSite(site) {
        for (const [day, a] of site) {
            await this.db.$executeRaw `
        INSERT INTO blog_site_daily
          (day, views, uniques, sessions, engaged_sessions, adblock, read_count, read_seconds, read_samples, depth_25, depth_50, depth_75, depth_100)
        VALUES (${day}, ${a.views}, ${a.uniques}, ${a.sessions}, ${a.engaged}, ${a.adblock}, ${a.readCount}, ${a.readSeconds}, ${a.readSamples}, ${a.d25}, ${a.d50}, ${a.d75}, ${a.d100})
        ON DUPLICATE KEY UPDATE
          views = views + VALUES(views), uniques = uniques + VALUES(uniques),
          sessions = sessions + VALUES(sessions), engaged_sessions = engaged_sessions + VALUES(engaged_sessions),
          adblock = adblock + VALUES(adblock), read_count = read_count + VALUES(read_count),
          read_seconds = read_seconds + VALUES(read_seconds), read_samples = read_samples + VALUES(read_samples),
          depth_25 = depth_25 + VALUES(depth_25), depth_50 = depth_50 + VALUES(depth_50),
          depth_75 = depth_75 + VALUES(depth_75), depth_100 = depth_100 + VALUES(depth_100)`;
        }
    }
    async writeDims(dims) {
        for (const chunk of BlogAnalyticsService_1.chunks([...dims.entries()])) {
            const values = chunk.map(([k, n]) => {
                const [day, dim, ...rest] = k.split('|');
                return generated_1.Prisma.sql `(${day}, ${dim}, ${rest.join('|')}, ${n})`;
            });
            await this.db.$executeRaw `
        INSERT INTO blog_dim_daily (day, dim, value, views) VALUES ${generated_1.Prisma.join(values)}
        ON DUPLICATE KEY UPDATE views = views + VALUES(views)`;
        }
    }
    async writeAds(ads) {
        if (!ads.size)
            return;
        const slots = await this.db.blogAdSlot.findMany({ select: { id: true, slotKey: true } });
        const idOf = new Map(slots.map((s) => [s.slotKey, s.id]));
        const values = [...ads.entries()].flatMap(([k, a]) => {
            const [day, key, cid] = k.split('|');
            const sid = idOf.get(key);
            return sid ? [generated_1.Prisma.sql `(${day}, ${sid}, ${Number(cid)}, ${a.imp}, ${a.clk})`] : [];
        });
        for (const chunk of BlogAnalyticsService_1.chunks(values)) {
            await this.db.$executeRaw `
        INSERT INTO blog_ad_daily (day, slot_id, creative_id, impressions, clicks) VALUES ${generated_1.Prisma.join(chunk)}
        ON DUPLICATE KEY UPDATE impressions = impressions + VALUES(impressions), clicks = clicks + VALUES(clicks)`;
        }
    }
    async report(fromIn, toIn) {
        const { from, to, prevFrom, prevTo } = BlogAnalyticsService_1.range(fromIn, toIn);
        const live = await this.liveViews();
        const data = await this.cache.getOrLoad(`blog-analytics:${from}:${to}`, blog_constants_1.TTL.analytics, async () => this.buildReport(from, to, prevFrom, prevTo));
        return { ...data, liveViews30m: live };
    }
    static range(fromIn, toIn) {
        const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
        const today = (0, blog_analytics_classify_1.utcDay)();
        let to = ok(toIn) ? toIn : today;
        let from = ok(fromIn) ? fromIn : (0, blog_analytics_classify_1.utcDay)(new Date(Date.now() - 29 * 86400_000));
        if (to > today)
            to = today;
        if (from > to)
            from = to;
        const spanDays = Math.min(366, Math.round((Date.parse(to) - Date.parse(from)) / 86400_000) + 1);
        from = (0, blog_analytics_classify_1.utcDay)(new Date(Date.parse(to) - (spanDays - 1) * 86400_000));
        const prevTo = (0, blog_analytics_classify_1.utcDay)(new Date(Date.parse(from) - 86400_000));
        const prevFrom = (0, blog_analytics_classify_1.utcDay)(new Date(Date.parse(prevTo) - (spanDays - 1) * 86400_000));
        return { from, to, prevFrom, prevTo };
    }
    async liveViews() {
        const minute = Math.floor(Date.now() / 60_000);
        const keys = Array.from({ length: 30 }, (_, i) => `blog:rt:${minute - i}`);
        const vals = await this.cache.mgetStrings(keys);
        return vals.reduce((sum, v) => sum + (v ? Number(v) || 0 : 0), 0);
    }
    async totals(from, to) {
        const [r] = await this.db.$queryRaw `SELECT COALESCE(SUM(views),0) views, COALESCE(SUM(uniques),0) uniques,
             COALESCE(SUM(sessions),0) sessions, COALESCE(SUM(engaged_sessions),0) engaged,
             COALESCE(SUM(adblock),0) adblock, COALESCE(SUM(read_count),0) read_count,
             COALESCE(SUM(read_seconds),0) read_seconds, COALESCE(SUM(read_samples),0) read_samples,
             COALESCE(SUM(depth_25),0) d25, COALESCE(SUM(depth_50),0) d50,
             COALESCE(SUM(depth_75),0) d75, COALESCE(SUM(depth_100),0) d100
      FROM blog_site_daily WHERE day BETWEEN ${from} AND ${to}`;
        const n = (k) => Number(r?.[k] ?? 0);
        const views = n('views');
        const sessions = n('sessions');
        return {
            views,
            uniques: n('uniques'),
            sessions,
            bounceRate: sessions ? Math.max(0, 1 - n('engaged') / sessions) : 0,
            readRate: views ? Math.min(1, n('read_count') / views) : 0,
            avgReadSeconds: n('read_samples') ? n('read_seconds') / n('read_samples') : 0,
            pagesPerSession: sessions ? views / sessions : 0,
            adblockRate: n('uniques') ? Math.min(1, n('adblock') / n('uniques')) : 0,
            _depth: [n('d25'), n('d50'), n('d75'), n('d100')],
        };
    }
    async dimTop(from, to, dim, limit = 10) {
        const rows = await this.db.$queryRaw `
      SELECT value, SUM(views) views FROM blog_dim_daily
      WHERE day BETWEEN ${from} AND ${to} AND dim = ${dim}
      GROUP BY value ORDER BY views DESC LIMIT ${limit}`;
        return rows.map((r) => ({ value: r.value, views: Number(r.views) }));
    }
    async buildReport(from, to, prevFrom, prevTo) {
        const [cur, prev, seriesRows, top, sources, referrers, searchEngines, ai, countries, devices, browsers, locales, adRows, published] = await Promise.all([
            this.totals(from, to),
            this.totals(prevFrom, prevTo),
            this.db.blogSiteDaily.findMany({
                where: { day: { gte: new Date(from), lte: new Date(to) } },
                select: { day: true, views: true, uniques: true },
                orderBy: { day: 'asc' },
            }),
            this.db.$queryRaw `SELECT post_id, locale, SUM(views) views, SUM(uniques) uniques, SUM(read_count) rc,
                 SUM(read_seconds) rs, SUM(read_samples) rn
          FROM blog_post_daily WHERE day BETWEEN ${from} AND ${to}
          GROUP BY post_id, locale ORDER BY views DESC LIMIT 15`,
            this.dimTop(from, to, 'source'),
            this.dimTop(from, to, 'referrer'),
            this.dimTop(from, to, 'search'),
            this.dimTop(from, to, 'ai'),
            this.dimTop(from, to, 'country', 15),
            this.dimTop(from, to, 'device'),
            this.dimTop(from, to, 'browser'),
            this.dimTop(from, to, 'locale'),
            this.db.$queryRaw `
          SELECT s.slot_key, d.creative_id, c.name, SUM(d.impressions) imp, SUM(d.clicks) clk
          FROM blog_ad_daily d JOIN blog_ad_slots s ON s.id = d.slot_id
          LEFT JOIN blog_ad_creatives c ON c.id = d.creative_id
          WHERE d.day BETWEEN ${from} AND ${to}
          GROUP BY s.slot_key, d.creative_id, c.name ORDER BY imp DESC LIMIT 50`,
            this.db.blogPost.count({ where: { status: 'published', deletedAt: null } }),
        ]);
        const trs = top.length
            ? await this.db.blogPostTranslation.findMany({
                where: { OR: top.map((t) => ({ postId: t.post_id, locale: t.locale })) },
                select: { postId: true, locale: true, title: true, slug: true },
            })
            : [];
        const trKey = (id, l) => `${id}|${l}`;
        const trMap = new Map(trs.map((t) => [trKey(t.postId, t.locale), t]));
        const byDay = new Map(seriesRows.map((r) => [(0, blog_analytics_classify_1.utcDay)(r.day), r]));
        const series = [];
        for (let t = Date.parse(from); t <= Date.parse(to); t += 86400_000) {
            const d = (0, blog_analytics_classify_1.utcDay)(new Date(t));
            const r = byDay.get(d);
            series.push({ day: d, views: r?.views ?? 0, uniques: r?.uniques ?? 0 });
        }
        const { _depth, ...totals } = cur;
        const { _depth: _p, ...previous } = prev;
        return {
            from,
            to,
            totals,
            previous,
            series,
            topPosts: top.map((t) => {
                const tr = trMap.get(trKey(t.post_id, t.locale));
                const views = Number(t.views);
                return {
                    postId: t.post_id.toString(),
                    title: tr?.title ?? `#${t.post_id}`,
                    locale: t.locale,
                    slug: tr?.slug ?? '',
                    views,
                    uniques: Number(t.uniques),
                    readRate: views ? Math.min(1, Number(t.rc) / views) : 0,
                    avgReadSeconds: Number(t.rn) ? Number(t.rs) / Number(t.rn) : 0,
                };
            }),
            sources,
            referrers,
            searchEngines,
            aiAssistants: ai,
            countries,
            devices,
            browsers,
            locales,
            depth: { d25: _depth[0], d50: _depth[1], d75: _depth[2], d100: _depth[3] },
            ads: adRows.map((a) => {
                const imp = Number(a.imp);
                const clk = Number(a.clk);
                return {
                    slotKey: a.slot_key,
                    label: Number(a.creative_id) === 0 ? 'AdSense' : (a.name ?? `Creative #${a.creative_id}`),
                    impressions: imp,
                    clicks: clk,
                    ctr: imp ? clk / imp : 0,
                };
            }),
            publishedPosts: published,
        };
    }
};
exports.BlogAnalyticsService = BlogAnalyticsService;
exports.BlogAnalyticsService = BlogAnalyticsService = BlogAnalyticsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [blog_prisma_service_1.BlogPrismaService,
        cache_service_1.CacheService])
], BlogAnalyticsService);
//# sourceMappingURL=blog.analytics.service.js.map