import { classifyKey, GROUP_IDS, expandCascades, NON_CACHE_KEYS, type KeyContext } from './cache-registry';

/**
 * "Clear Everything" must reach every cache key the code can write, and must
 * never reach a lock / rate limit / counter. This spec pins BOTH, with one
 * concrete sample key per key family found in the source.
 *
 * When you add a cache: add its sample to CACHES and (if it is not already
 * covered) a group in cache-registry.ts. When you add state: add it to
 * STATE and to NON_CACHE_KEYS. `npm run cache:audit` is the same check against a
 * real Redis (run it on production) and catches anything this list forgot.
 */
const ctx: KeyContext = { version: async () => 7 };

/** key -> the group id that must own it (or null = just "some group"). */
const CACHES: Array<[string, string | null]> = [
  // orders - the view page, queue, timeline
  ['ord:one:34707', 'orders.documents'],
  ['act:feed:order:34707', 'orders.documents'],
  ['ord:fin:34707', 'orders.finBadges'],
  ['ord:list2:all:x4:-:-:p1:n25', 'orders.queue'],
  ['ord:cnt2:all:-:-:p1', 'orders.queue'],
  ['ord:mny2:all:x4:-:p1', 'orders.queue'],
  ['ord:money:v7:all:x4', 'orders.money'],
  ['ord:fopt:prod:blue:20', 'orders.filterOptions'],
  ['ord:fopt:quick:v3:all:12345', 'orders.filterOptions'],
  ['ord:countries:all', 'orders.countries'],
  ['ord:countries:u:34', 'orders.countries'],
  ['ord:agents:all', 'orders.agents'],
  ['ord:fprof:1:cod', 'orders.feeProfiles'],
  ['ord:picker:s2:v7:1:0:5:sku:0', 'pricing.sellPicker'],
  ['cat:reasons:all', 'orders.reasons'],
  ['perishable:batches:12', 'perishable.batches'],
  ['qs:info:34707', 'qs.tracking'],
  ['qs:awb:34707', 'qs.tracking'],
  ['qs:track:9', 'qs.tracking'],
  ['user:label:34', 'user.labels'],
  ['user:uname:34', 'user.labels'],
  // wallet / invoices
  ['wallet:ov:u273', 'wallet'],
  ['wallet:life:r4:u116:v6', 'wallet'],
  ['wallet:t12:u1|1|25|date', 'wallet'],
  ['wallet:t22:u1|1|25', 'wallet'],
  ['wallet:t32:u1|1|25', 'wallet'],
  ['wallet:countries2:all', 'wallet'],
  ['wallet:tcol2:nopii|1|25|date|desc|[]', 'wallet'],
  ['wallet:tcos2:[]', 'wallet'],
  ['inv:list2:nopii|1|25|desc|', 'invoices'],
  ['pur:orders:1111:9f2c', 'purchases'],
  ['traderw:ov:3', 'traderWallet'],
  ['traderw:list:[3]|1|25|date|desc', 'traderWallet'],
  ['traderw:totals:[3]', 'traderWallet'],
  ['traderw:countries:3', 'traderWallet'],
  // reports / insights / stock
  ['rpt:v7:abc', 'reports'],
  ['rpt:v7:mst:495000:abc', 'reports'],
  ['rpt:v7:mst:495000:all', 'reports'],
  ['rpt:v7:pst:495000:win:every', 'reports'],
  ['stk:mv:v7:abc', 'reports'],
  ['stk:sk:v7:abc', 'reports'],
  ['ins:v7:abc', 'insights'],
  ['ins:mp:v7:abc', 'catalog'],
  ['agp:v7:abc', 'agentperf'],
  ['opp:v7:r3:abc', 'opperf'],
  ['oppt:v7:r3:abc:OPEN:1:25:UPDATED:DESC', 'opperf'],
  // admin / auth
  ['admin:v7:read:users:abc', 'admin'],
  ['admin:v7:count:users:abc', 'admin'],
  ['admin:v7:product:5:header', 'admin'],
  ['admin:v7:productform:lookups', 'admin'],
  ['adm:acctmgr:all', 'admin.accountManagers'],
  ['activitylog:list:abc', 'activitylog'],
  ['activitylog:actors:nopii:ab:20', 'activitylog'],
  ['logs:v1:day:2026-10-26:counts', 'activitylog'],
  ['auth:v7:me:u1', 'authz'],
  ['auth:v7:profile:u1', 'authz'],
  ['authz:v7:perms:u1', 'authz'],
  ['auth:actv:u1', 'auth.me'],
  ['notif:prefs:u1', 'notifications.prefs'],
  ['cfg:yallahsell-merchants', 'settings.inHouse'],
  // catalog / content
  ['catalog:v7:home:en', null],
  ['catalog:v7:list:abc', null],
  ['catalog:v7:product:slug:en', null],
  ['catalog:v7:product-private:slug:1:en', null],
  ['catalog:v7:fees:all', null],
  ['catalog:v7:lanes:all', null],
  ['catalog:sections', 'catalog'],
  ['geo:countries', 'geo'],
  ['geo:countries:all', 'geo'],
  ['geo:dialcodes', 'geo'],
  ['geo:cities:1', 'geo'],
  ['geo:areas:245', 'geo'],
  ['finance:pfees:all:v5', 'finance.profileFees'],
  ['agency:members:v7:42', 'agency'],
  ['agency:brand:v7:acme', 'agency'],
  ['agency:contact:v7:42', 'agency'],
  ['subs:v7:mine:42', 'subs'],
  ['subs:v7:admin:1|25|||', 'subs'],
  ['pricing:sellrules:all', 'pricing.sell'],
  ['sell:price:0:5', 'pricing.sell'],
  ['sell:primary:5', 'pricing.sell'],
  ['cat:int:v7:list:abc', 'integrations'],
  ['int:skus:1062584', 'integrations.skus'],
  ['cat:lp:v7:page:slug', 'landing'],
  ['cat:lp:v7:user:5', 'landing'],
  ['cat:lp:v7:store:slug', 'landing'],
  ['cat:lp:v7:host:shop.example.com', 'landing'],
  ['cat:lp:v7:sitemap', 'landing'],
  ['cat:lp:fees', 'landing'],
  ['cat:lp:countries', 'landing'],
  // blog
  ['blog:v7:ads', 'blog'],
  ['blog:v7:cats:en', 'blog'],
  ['blog:v7:post:en:hello', 'blog'],
  ['blog-analytics:2026-10-01:2026-10-26', 'blog.analytics'],
];

/** Keys that must SURVIVE "Clear Everything". */
const STATE: string[] = [
  'ver:catalog',
  'ver:ordone',
  'rl:auth:login:1.2.3.4:55',
  'rl:authfail:login:a@b.c',
  'rl:lpv:1.2.3.4:9',
  'rl:blog:search:1.2.3.4:5',
  'int:seen:5:evt1',
  'int:rate:5:99',
  'partner:rate:5:99',
  'qs:webhook:rate',
  'qs:cron:lock',
  'qs:scan:abc:1',
  'mps:cursor',
  'mps:sync:lock',
  'fx:sync:slot',
  'wallet:reset:lock',
  'ordmoney:backfill',
  'activity:seen:7f0c',
  'logstat:2026-10-26',
  'blog:sched:123',
  'blog:rt:123',
  'blog:uv:2026-10-26:v1',
  'blog:ab:2026-10-26:v1',
  'blog:idem:3:key',
  'auth:rot:abcdef',
  'auth:pendingRef:u9',
  'goauth:state:abc',
  'access:link:abcdef',
  'legacy:link:tok',
  'export:job:abc',
  'reports:job:abc',
];

describe('cache registry coverage', () => {
  it.each(CACHES)('%s is reachable by a flush group', async (key, owner) => {
    const c = await classifyKey(key, ctx);
    expect(c.kind).toBe('group');
    if (owner && c.kind === 'group') {
      // The owner may be the group itself or a parent that cascades into it.
      const reached = c.id === owner || expandCascades(owner).some((g) => g.id === c.id);
      expect(reached).toBe(true);
    }
  });

  it.each(STATE)('%s is state and is NOT reachable by "Everything"', async (key) => {
    const c = await classifyKey(key, ctx);
    expect(c.kind).toBe('state');
  });

  it('"Everything" cascades into every registered group, none left out', () => {
    const reached = new Set(expandCascades('all').map((g) => g.id));
    for (const id of GROUP_IDS) expect(reached.has(id)).toBe(true);
  });

  it('every never-flush entry says why', () => {
    for (const s of NON_CACHE_KEYS) expect(s.why.length).toBeGreaterThan(10);
  });
});
