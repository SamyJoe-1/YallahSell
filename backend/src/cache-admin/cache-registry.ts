/**
 * The cache map: every Redis key this system writes, declared in one place.
 *
 * WHY A REGISTRY AND NOT A PILE OF FLUSH ENDPOINTS
 * ------------------------------------------------
 * Cache keys are written in ~6 services and read in ~15 places. A flush tool
 * that hardcodes key strings drifts the moment someone adds a cached query,
 * and a stale flush tool is worse than none — you press the button, believe
 * the cache is clear, and ship the stale data anyway. So key *shape* is
 * declared here, once, and both the CLI and the dashboard render themselves
 * from this list. Adding a cached slice = adding a group here; the UI, the
 * CLI, and the blast-radius preview all pick it up with no further work.
 *
 * TWO FLUSH STRATEGIES, DELIBERATELY
 * -----------------------------------
 * - `version`: bump `ver:{ns}` — one INCR, atomic, instant, orphans an entire
 *   namespace regardless of size. Cannot be scoped to part of a namespace.
 * - `pattern`: SCAN + UNLINK matching keys. Slower (walks the keyspace) but
 *   scopes to a *sub-slice* — "just the homepage docs, leave the lists warm".
 *
 * A whole-namespace flush therefore uses `version` (O(1)), while sub-group and
 * per-item flushes use `pattern`/exact keys. That split is the reason
 * "flush only the search cache" is possible at all.
 *
 * CASCADES (the honest answer to "flush product 595")
 * ---------------------------------------------------
 * Most entities are not addressable by their own key — product 595 lives
 * *embedded inside* homepage documents, list pages and search results. There
 * is no product→key index (building one would cost a write per product per
 * cached document, permanently, to save a rebuild that costs ~18 indexed
 * queries). So an item flush deletes whatever keys DO carry that id, then
 * cascades to the groups that embed it. The caller is always shown the full
 * blast radius before it fires — the cascade is visible, never silent.
 */

export type FlushStrategy =
  | {
      kind: 'version';
      ns: string;
      /**
       * Key prefixes whose keys embed THIS namespace's version number, used to
       * sweep the generation a bump strands. Usually just `[ns]`, but not
       * always: `auth:v{N}:me:*` embeds the *authz* version (a me() snapshot
       * contains permissions, so it must die with them). Miss a prefix here
       * and that generation leaks until TTL instead of being reclaimed.
       */
      orphanPrefixes: string[];
    }
  | { kind: 'pattern'; patterns: (ctx: KeyContext) => Promise<string[]> }
  | { kind: 'noop' };

export interface KeyContext {
  /** Current version of a namespace, for building `{ns}:v{N}:…` patterns. */
  version(ns: string): Promise<number>;
}

export interface CacheGroup {
  /** Stable id used by the CLI (`npm run cache:flush -- catalog.home`). */
  id: string;
  label: string;
  description: string;
  /** How to flush the whole group. */
  strategy: FlushStrategy;
  /** Patterns used ONLY for counting/inspection in the dashboard. */
  inspect?: (ctx: KeyContext) => Promise<string[]>;
  /**
   * Exact keys for a single item, when the id is part of the key. Returning
   * an empty array means "this entity is not individually addressable" — the
   * flush then relies entirely on `cascades`, and the UI says so.
   */
  itemKeys?: (id: string, ctx: KeyContext) => Promise<string[]>;
  /** Group ids that embed this group's data and must be flushed with it. */
  cascades?: string[];
  /** Rebuild the backend cache in-process after flushing (see admin service). */
  rewarm?: boolean;
  /** Next.js cache tags invalidated after the Redis flush + re-warm. */
  nextTags?: string[];
  /** Shown in the UI as a warning before firing. */
  impact: 'low' | 'medium' | 'high';
}

const catalogPrefix = async (ctx: KeyContext): Promise<string> =>
  `catalog:v${await ctx.version('catalog')}`;
const authzPrefix = async (ctx: KeyContext): Promise<string> =>
  `authz:v${await ctx.version('authz')}`;
const authPrefix = async (ctx: KeyContext): Promise<string> =>
  `auth:v${await ctx.version('authz')}`;

/**
 * Every REAL cache group — everything except `all` itself. `all`'s cascade
 * list is derived from this array below, not hand-typed, so "Everything"
 * cannot go stale the way it did once already: a new group added here is
 * covered by "Clear Everything" the moment it's added, with no second edit
 * to remember.
 */
const REGISTERED_GROUPS: readonly CacheGroup[] = [
  // ── Catalog ───────────────────────────────────────────────────────────────
  {
    id: 'catalog',
    label: 'Catalog (everything)',
    description:
      'Homepage documents, product lists, counts, facets, search results and section config. One atomic version bump — instant regardless of key count. The homepage is re-warmed immediately so no visitor pays the rebuild.',
    // `ins:mp` = the Insights product breakdown, keyed on THIS namespace's version
    // (not Insights'), so a catalog flush is what refreshes it.
    strategy: { kind: 'version', ns: 'catalog', orphanPrefixes: ['catalog', 'ins:mp'] },
    inspect: async (ctx) => [
      `${await catalogPrefix(ctx)}:*`,
      'catalog:sections',
      `ins:mp:v${await ctx.version('catalog')}:*`,
    ],
    rewarm: true,
    nextTags: ['catalog'],
    impact: 'medium',
  },
  {
    id: 'catalog.home',
    label: 'Catalog · homepage documents',
    description:
      'The pre-assembled homepage document per locale (ar/en/ru). Flushing re-warms immediately, so the next visitor still gets a Redis hit rather than a rebuild.',
    strategy: {
      kind: 'pattern',
      patterns: async (ctx) => [`${await catalogPrefix(ctx)}:home:*`],
    },
    rewarm: true,
    nextTags: ['catalog:home'],
    impact: 'low',
  },
  {
    id: 'catalog.lists',
    label: 'Catalog · product lists & counts',
    description:
      'Paginated product-list pages and their total counts, keyed by filter fingerprint. Highest key cardinality in the system — one key per distinct filter combination.',
    strategy: {
      kind: 'pattern',
      patterns: async (ctx) => {
        const p = await catalogPrefix(ctx);
        return [`${p}:list:*`, `${p}:count:*`];
      },
    },
    nextTags: ['catalog:list'],
    impact: 'medium',
  },
  {
    id: 'catalog.facets',
    label: 'Catalog · filter facets',
    description:
      'Category / country / price-range facet values per locale, shown in the product-list filter sidebar.',
    strategy: {
      kind: 'pattern',
      patterns: async (ctx) => [`${await catalogPrefix(ctx)}:facets:*`],
    },
    nextTags: ['catalog:facets'],
    impact: 'low',
  },
  {
    id: 'catalog.search',
    label: 'Catalog · search results',
    description:
      'Search suggestions and resolved FULLTEXT id sets, keyed by normalised query. Flush after re-indexing or editing product titles.',
    strategy: {
      kind: 'pattern',
      patterns: async (ctx) => {
        const p = await catalogPrefix(ctx);
        return [`${p}:search:*`, `${p}:searchids:*`];
      },
    },
    nextTags: ['catalog:search'],
    impact: 'low',
  },
  {
    id: 'catalog.sections',
    label: 'Catalog · homepage section config',
    description:
      'The configured homepage rails (which section, which order, which titles). Cascades to the homepage documents that are built from it.',
    strategy: {
      kind: 'pattern',
      patterns: async () => ['catalog:sections'],
    },
    cascades: ['catalog.home'],
    rewarm: true,
    nextTags: ['catalog:home'],
    impact: 'low',
  },

  {
    id: 'aff.referrals',
    label: 'Affiliate · referred merchants',
    description:
      'The merchant → referrer map settlement checks before looking for an affiliate commission. Registration refreshes it by itself; flush after editing users.referred_by directly in SQL, or a referred merchant keeps earning nothing for up to a minute per server.',
    strategy: {
      kind: 'pattern',
      patterns: async () => ['aff:referrals'],
    },
    impact: 'low',
  },

  {
    id: 'agency',
    label: 'Agencies · members, branding, contact',
    description:
      'Agency member lists, the public branded-page lookup and the sidebar contact phone. A membership change already bumps the namespace. Flush after editing users.agency_id or agencies directly in SQL, otherwise an agency keeps seeing the old merchant set until the 24h TTL.',
    strategy: { kind: 'version', ns: 'agency', orphanPrefixes: ['agency:members', 'agency:brand', 'agency:contact'] },
    impact: 'medium',
  },
  {
    id: 'subs',
    label: 'Agency subscriptions',
    description:
      'The staff list and each agency subscription card. Every write bumps the namespace; days-left, expired and can-pay are computed per request and never cached.',
    strategy: { kind: 'version', ns: 'subs', orphanPrefixes: ['subs'] },
    impact: 'low',
  },

  // ── Entity-scoped catalog groups (item flush + cascade) ───────────────────
  {
    id: 'catalog.products',
    label: 'Products',
    description:
      'Products are cached embedded inside homepage documents, list pages and search results — there is no per-product key today, so flushing one product cascades to the groups that contain it. Give an id to flush one product, or leave it empty to flush all product-bearing caches.',
    strategy: { kind: 'noop' },
    // No per-product key exists yet. The day a product-detail cache key is
    // added, return it here and the item flush narrows automatically — the
    // CLI and dashboard need no change.
    itemKeys: async () => [],
    cascades: ['catalog.home', 'catalog.lists', 'catalog.search'],
    rewarm: true,
    nextTags: ['catalog'],
    impact: 'medium',
  },
  {
    id: 'catalog.categories',
    label: 'Categories',
    description:
      'Categories appear in facets, homepage rails and list filters. Flushing one category cascades to those groups; there is no per-category key today.',
    strategy: { kind: 'noop' },
    itemKeys: async () => [],
    cascades: ['catalog.facets', 'catalog.home', 'catalog.lists'],
    rewarm: true,
    nextTags: ['catalog'],
    impact: 'medium',
  },

  {
    id: 'perishable.batches',
    label: 'Perishable stock batches',
    description:
      'Open expiry batches per product (perishable:batches:{productId}). Rebuilt from MySQL on the next read.',
    strategy: { kind: 'pattern', patterns: async () => ['perishable:batches:*'] },
    itemKeys: async (id) => [`perishable:batches:${id}`],
    impact: 'low',
  },

  // ── Identity ──────────────────────────────────────────────────────────────
  {
    id: 'authz',
    label: 'Permissions (all users)',
    description:
      "Every user's effective permission set AND every cached me() snapshot — they share one namespace version because me() embeds permissions. Use after editing roles, role_permissions or the permissions table directly in SQL.",
    // Both prefixes: bumping `authz` orphans the permission sets AND every
    // cached me() snapshot, because me() keys are built from the same version.
    strategy: {
      kind: 'version',
      ns: 'authz',
      orphanPrefixes: ['authz', 'auth'],
    },
    inspect: async (ctx) => [
      `${await authzPrefix(ctx)}:perms:*`,
      `${await authPrefix(ctx)}:me:*`,
      `${await authPrefix(ctx)}:profile:*`,
    ],
    impact: 'high',
  },
  {
    id: 'auth.me',
    label: 'User profile snapshots',
    description:
      'Cached me() responses AND profile-page snapshots, leaving permission sets warm. Use after editing users rows (name, status, avatar, handle, social links) without touching roles.',
    strategy: {
      kind: 'pattern',
      patterns: async (ctx) => [
        `${await authPrefix(ctx)}:me:*`,
        // The profile page's DB snapshot. It shares the `auth` prefix and the
        // `authz` version with me() ON PURPOSE — both hold columns of the same
        // users row, so anything that stales one stales the other, and a
        // separate namespace would be a second thing to remember to flush.
        `${await authPrefix(ctx)}:profile:*`,
        // The account kill-switch guard flag (`auth:actv:u{id}`, token.service).
        // NOT version-prefixed — a bare literal per user, written through on
        // every enable/disable. Belongs here: it is another per-user snapshot of
        // a users-row column, staled by exactly the same edits as me().
        'auth:actv:u*',
      ],
    },
    impact: 'low',
  },
  {
    id: 'user',
    label: 'One user (permissions + profile)',
    description:
      'Genuinely per-item: all three keys carry the user id, so flushing user 42 touches exactly three keys and nobody else is affected. This is the surgical one.',
    strategy: { kind: 'noop' },
    itemKeys: async (id, ctx) => [
      `${await authzPrefix(ctx)}:perms:u${id}`,
      `${await authPrefix(ctx)}:me:u${id}`,
      `${await authPrefix(ctx)}:profile:u${id}`,
    ],
    impact: 'low',
  },

  // ── Admin dashboard reads ─────────────────────────────────────────────────
  {
    id: 'admin',
    label: 'Dashboard lists & counts',
    description:
      'Every cached admin READ: the users, roles, permissions, products, countries, lanes, categories, collections, banners and archive lists, their single-record fetches, the option lists behind the form pickers, and the row counts. One atomic version bump. Every admin write already bumps this namespace, so this button is for the case where the database was edited directly in SQL.',
    // Versioned, not pattern-based: this namespace has the second-highest key
    // cardinality in the system (one key per entity × filter × page × sort ×
    // viewer capability), and a SCAN over it to serve a button press is the
    // command that stalls a production Redis. One INCR orphans all of it.
    strategy: {
      kind: 'version',
      ns: 'admincount',
      orphanPrefixes: ['admin'],
    },
    inspect: async (ctx) => {
      const v = await ctx.version('admincount');
      return [
        `admin:v${v}:read:*`,
        `admin:v${v}:count:*`,
        `admin:v${v}:productform:lookups`,
        `admin:v${v}:product:*:header`,
      ];
    },
    impact: 'low',
  },

  // ── Finance ───────────────────────────────────────────────────────────────
  {
    id: 'finance.profileFees',
    label: 'Fee profiles',
    description:
      'The per-country fee price lists, cached as ONE document holding the whole table (a few hundred rows). Flush after editing profile_fees directly in SQL — the dashboard already flushes it on every save. Rebuild is a single indexed query, so this is as cheap as a flush gets.',
    strategy: {
      kind: 'pattern',
      // An exact key, expressed as a pattern because that is the only strategy
      // that takes a literal. NOT versioned: one key does not need a namespace
      // version to orphan, and a version would make the fee engine's hot lookup
      // pay a `ver:` GET before every read of a value that changes monthly.
      patterns: async () => ['finance:pfees:all:v5'],
    },
    inspect: async () => ['finance:pfees:all:v5'],
    impact: 'low',
  },

  // ── Sell pricing ──────────────────────────────────────────────────────────
  {
    id: 'pricing.sell',
    label: 'Up-sell & cross-sell pricing',
    description:
      "What an up-sell or a cross-sell costs (035): the per-country floor and auto amounts as ONE document, plus one entry per (owner, SKU) configured price. Both are invalidated on every save from the Pricing dialog and the country fees form, so this button is for after editing country_fees or product_sell_prices directly in SQL. Bumping the version also orphans every order picker page, which is deliberate — the picker's key carries none of this configuration, and without the bump a newly-priced product would not appear in it for up to six hours.",
    strategy: {
      kind: 'pattern',
      // The literal rules document plus the per-SKU entries. The PICKER's own
      // 6h results are not here — they carry none of this configuration in
      // their key and are orphaned by a version bump instead of a scan, which
      // is what `pricing.sellPicker` below is for. Press both after a manual
      // SQL edit; the dialog's own save already does both in one flow.
      patterns: async () => [
        'pricing:sellrules:all',
        'sell:price:*',
        // 043 per-country primary-margin policy, one key per SKU. Same
        // lifecycle as sell:price:* (Pricing dialog / country_fees / Margin
        // Profiles), so it flushes with them rather than as its own button.
        'sell:primary:*',
      ],
    },
    inspect: async () => ['pricing:sellrules:all', 'sell:price:*', 'sell:primary:*'],
    impact: 'low',
  },
  {
    id: 'pricing.sellPicker',
    label: 'Order product picker',
    description:
      "Every cached page of the order picker (Add primary / Up-sell / Cross-sell). Its key is the filter signature and carries none of the pricing configuration, so a newly-priced or newly-linked product would otherwise stay invisible in it for up to six hours. One atomic version bump — instant regardless of key count.",
    strategy: {
      kind: 'version',
      ns: 'sellcfg',
      orphanPrefixes: ['ord:picker', 'ord:picker:s2'],
    },
    inspect: async (ctx) => [`ord:picker:v${await ctx.version('sellcfg')}:*`],
    impact: 'low',
  },

  // ── Geography ─────────────────────────────────────────────────────────────
  {
    id: 'geo',
    label: 'Geography (countries, dial codes, cities, areas)',
    description:
      'The country picker behind every market-scoped form (integrations, landing pages), the country dial-code + flag list behind every phone field, and the city/area address pickers. Reference tier — a 30-day TTL and no per-write invalidation on the seed path, so this is the button to press after editing countries, cities or areas (flag_svg, phone_code, names, sort order) directly in SQL. Rebuild is one indexed query per list, lazily on next form open.',
    strategy: {
      // Literal key + two parent-scoped globs, expressed as patterns because
      // that is the strategy that takes a literal (same shape as
      // finance.profileFees). NOT versioned: these keys carry no `v{N}` segment,
      // and adding one would make GeoService pay a `ver:` GET before every
      // read of a list that changes a few times a year.
      kind: 'pattern',
      patterns: async () => ['geo:countries', 'geo:countries:*', 'geo:dialcodes', 'geo:cities:*', 'geo:areas:*'],
    },
    inspect: async () => ['geo:countries', 'geo:dialcodes', 'geo:cities:*', 'geo:areas:*'],
    impact: 'low',
  },

  // ── Orders ────────────────────────────────────────────────────────────────
  {
    id: 'orders.agents',
    label: 'Order "Assign" agent list',
    description:
      'The operator directory behind the Orders → Assign picker (every active user holding an order-handling role — agent, supervisor). ONE document, 24h TTL. It is invalidated automatically whenever a user is created, edited, activated or has their roles changed, so this button is only for after editing users, user_roles or roles directly in SQL. Rebuild is a single indexed query on next open.',
    strategy: {
      // Single literal key, same shape as finance.profileFees. NOT versioned:
      // one key orphans itself with a plain DEL, and a version segment would
      // make the picker pay a `ver:` GET before a read that changes a handful
      // of times a month.
      kind: 'pattern',
      patterns: async () => ['ord:agents:all'],
    },
    inspect: async () => ['ord:agents:all'],
    impact: 'low',
  },
  {
    id: 'orders.counts',
    label: 'Order list counts',
    description:
      'The per-filter row totals on the Orders list and the section signal badges (`ord:counts:v{N}:*`). Bumped by every order write that moves a status bucket; this button is for after editing orders directly in SQL. One atomic version bump.',
    strategy: {
      kind: 'version',
      ns: 'ordcounts',
      orphanPrefixes: ['ord:counts'],
    },
    inspect: async (ctx) => [`ord:counts:v${await ctx.version('ordcounts')}:*`],
    impact: 'low',
  },
  {
    id: 'orders.finBadges',
    label: 'Order money badges',
    description:
      'The per-order estimated/actual profit or fees shown in the Orders table (`ord:fin:{id}`). Refreshed automatically by every item/status/client edit and by every fee-profile save; this button is for after editing orders, fee profiles or country fees directly in SQL. One atomic version bump.',
    strategy: {
      kind: 'version',
      ns: 'orderfin',
      orphanPrefixes: ['ord:fin'],
    },
    // A real glob: the dashboard SCANs this to count keys, and the audit matches
    // against it. (It used to be a human-readable label, which matched nothing.)
    inspect: async () => ['ord:fin:*'],
    impact: 'low',
  },
  {
    id: 'orders.feeProfiles',
    label: 'Order fee-profile resolution',
    description:
      'The resolved call-center / logistic / full-operation fee profile per (country, operation) — `ord:fprof:{country}:{op}`, consumed on every order price computation. Reference tier, no version segment; flush after editing profile_fees or integration_fee_profile rows in SQL.',
    strategy: {
      kind: 'pattern',
      patterns: async () => ['ord:fprof:*'],
    },
    inspect: async () => ['ord:fprof:*'],
    impact: 'low',
  },
  {
    id: 'orders.reasons',
    label: 'Order reason list',
    description:
      'The whole order status-change reason table as one document (`cat:reasons:all`, 30-day TTL). Flush after editing the reasons table in SQL.',
    strategy: {
      kind: 'pattern',
      patterns: async () => ['cat:reasons:all'],
    },
    inspect: async () => ['cat:reasons:all'],
    impact: 'low',
  },

  // ── Reports ───────────────────────────────────────────────────────────────
  {
    id: 'reports',
    label: 'Reports & analytics',
    description:
      'Every cached /reports payload — one key per filter signature (`rpt:v{N}:{sig}`). Bumped by every order write that moves a status bucket, so this is for after a direct SQL edit. One atomic version bump regardless of key count.',
    strategy: {
      kind: 'version',
      ns: 'reports',
      // `stk` = the Stock Management pages (`stk:mv|sk:v{N}:...`): StockReportService
      // reads this same namespace, and a prefix left out here leaks a generation per bump.
      orphanPrefixes: ['rpt', 'stk:mv', 'stk:sk'],
    },
    inspect: async (ctx) => [
      `rpt:v${await ctx.version('reports')}:*`,
      `stk:*:v${await ctx.version('reports')}:*`,
    ],
    impact: 'low',
  },
  {
    id: 'insights',
    label: 'Insights & performance',
    description:
      'Every cached /insights payload — one key per filter signature (`ins:v{N}:{sig}`). Its own namespace beside Reports because a logged CALL invalidates this and not that; bumped by every order status write and every contact, so this button is for after a direct SQL edit. One atomic version bump regardless of key count.',
    strategy: {
      kind: 'version',
      ns: 'insights',
      orphanPrefixes: ['ins'],
    },
    inspect: async (ctx) => [`ins:v${await ctx.version('insights')}:*`],
    impact: 'low',
  },
  {
    id: 'agentperf',
    label: 'Agent performance',
    description:
      'Every cached /agents-performance payload — one key per filter signature (`agp:v{N}:{sig}`). Its own namespace beside Reports/Insights for the same reason: a logged CALL invalidates this and not Reports. Bumped by every order status write, every agent assignment and every contact; this button is for after a direct SQL edit. One atomic version bump regardless of key count.',
    strategy: {
      kind: 'version',
      ns: 'agentperf',
      orphanPrefixes: ['agp'],
    },
    inspect: async (ctx) => [`agp:v${await ctx.version('agentperf')}:*`],
    impact: 'low',
  },
  {
    id: 'opperf',
    label: 'Operation performance',
    description:
      'Every cached /operation-performance card set and table page (`opp:v{O}:r{R}:{sig}`, `oppt:v{O}:r{R}:…`). Keys carry BOTH this version and the reports one; this namespace is bumped by every order write (dispatch advances and assignments included), so this button is for after a direct SQL edit. One atomic version bump regardless of key count.',
    strategy: {
      kind: 'version',
      ns: 'opperf',
      orphanPrefixes: ['opp', 'oppt'],
    },
    inspect: async (ctx) => {
      const v = await ctx.version('opperf');
      return [`opp:v${v}:*`, `oppt:v${v}:*`];
    },
    impact: 'low',
  },

  // ── Integrations ──────────────────────────────────────────────────────────
  {
    id: 'integrations',
    label: 'Integrations (per-merchant lists)',
    description:
      "Each merchant's Stores → Integrations list as one document (`cat:int:v{N}:user:{id}:{pii|nopii}`). Invalidated on every integration create/edit/delete; this button is for after a direct SQL edit. One atomic version bump. Does NOT touch `int:seen:*` — those are intake de-duplication markers and must not be cleared.",
    strategy: {
      kind: 'version',
      ns: 'int',
      orphanPrefixes: ['cat:int'],
    },
    inspect: async (ctx) => [`cat:int:v${await ctx.version('int')}:*`],
    impact: 'low',
  },
  {
    id: 'integrations.skus',
    label: 'Integration picked products',
    description:
      'The SKU codes picked on each integration (`int:skus:{id}`, 30d). Rewritten on integration save, dropped when a picked product is saved; a missing key rebuilds on the next order.',
    strategy: { kind: 'pattern', patterns: async () => ['int:skus:*'] },
    inspect: async () => ['int:skus:*'],
    impact: 'low',
  },

  // ── Landing pages ─────────────────────────────────────────────────────────
  {
    id: 'landing',
    label: 'Landing pages',
    description:
      "Every landing-page cache: the public composed payloads (`cat:lp:v{N}:page:{slug}`), each seller's builder list (`cat:lp:v{N}:user:{id}`), and the unversioned picker lists (`cat:lp:fees`, `cat:lp:countries`). A scan-and-delete over the whole `cat:lp:` prefix, so it catches the versioned and unversioned keys in one pass.",
    strategy: {
      kind: 'pattern',
      patterns: async () => ['cat:lp:*'],
    },
    inspect: async () => ['cat:lp:*'],
    impact: 'low',
  },

  // ── Notifications ─────────────────────────────────────────────────────────
  {
    id: 'notifications.prefs',
    label: 'Notification preferences',
    description:
      "Per-user notification preference documents (`notif:prefs:u{id}`, 24h TTL, invalidated on save). Flush after editing notification_preferences in SQL. Does NOT touch `notif:sweep:lock`, which is a cron mutex, not a cache.",
    strategy: {
      kind: 'pattern',
      patterns: async () => ['notif:prefs:u*'],
    },
    inspect: async () => ['notif:prefs:u*'],
    impact: 'low',
  },

  // ── User display-name micro caches ───────────────────────────────────────
  {
    id: 'user.labels',
    label: 'Actor name lookups',
    description:
      'The tiny "who did this" caches behind order logs and audit trails — display name (`user:label:{id}`) and handle (`user:uname:{id}`). Pure 24h TTL, no per-write invalidation, so this is the button to press after a user is renamed and the old name is still showing in the timelines.',
    strategy: {
      kind: 'pattern',
      patterns: async () => ['user:label:*', 'user:uname:*'],
    },
    inspect: async () => ['user:label:*', 'user:uname:*'],
    impact: 'low',
  },

  // ── Fee waiver (122) ──────────────────────────────────────────────────────
  {
    id: 'orders.feeWaiver',
    label: 'Free-of-fees flag',
    description:
      'Per-account "is the free-of-fees grant on?" boolean (`feewaiver:on:{userId}`), 24h TTL, dropped on the admin save and when the last free slot is used. Only gates whether order creation tries to take a slot; the decision itself is made under a row lock in the database.',
    strategy: {
      kind: 'pattern',
      patterns: async () => ['feewaiver:on:*'],
    },
    inspect: async () => ['feewaiver:on:*'],
    impact: 'low',
  },

  // ── Orders: the view page, the queue, the timeline ────────────────────────
  {
    id: 'orders.documents',
    label: 'Order view page (document, timeline, money badge, tracking)',
    description:
      'Everything the order VIEW page reads: the cached order document (`ord:one:{id}` - products, client, calls, status, and the names it embeds from products, stores, geo and users), its timeline (`act:feed:order:{id}`), the money badge (`ord:fin:{id}`) and the tracking snippet (`qs:info:{id}`). Give an order id to flush just that order; leave it empty to flush every order. Use after editing orders, order_items, order_contacts, product titles, stores or users directly in SQL. The document is flushed by one version bump (each copy reads as stale and rebuilds on the next open), the rest by scan.',
    strategy: { kind: 'version', ns: 'ordone', orphanPrefixes: [] },
    inspect: async () => ['ord:one:*', 'act:feed:order:*'],
    itemKeys: async (id) => [
      `ord:one:${id}`,
      `ord:fin:${id}`,
      `act:feed:order:${id}`,
      `qs:info:${id}`,
      `qs:awb:${id}`,
    ],
    cascades: ['orders.timeline', 'orders.finBadges', 'orders.queue', 'qs.tracking'],
    impact: 'low',
  },
  {
    id: 'orders.timeline',
    label: 'Order timelines',
    description:
      'Every cached order timeline (`act:feed:order:{id}`). Dropped automatically the moment an activity row for the order lands in MySQL; this button is for rows inserted or edited directly in SQL.',
    strategy: { kind: 'pattern', patterns: async () => ['act:feed:*'] },
    inspect: async () => ['act:feed:*'],
    impact: 'low',
  },
  {
    id: 'orders.queue',
    label: 'Order queue (list pages, counts, money cards, search)',
    description:
      'The Orders table pages (`ord:list2:*`), the status-tab counts (`ord:cnt2:*`), the money cards (`ord:money:*`, `ord:mny2:*`), the filter dropdown options (`ord:fopt:*`) and the visible-countries list (`ord:countries:*`). Every order write refreshes these automatically; this button is for after editing orders directly in SQL. Flushed by version bumps - atomic, no scan except the small option lists.',
    strategy: { kind: 'version', ns: 'ordlist', orphanPrefixes: ['ord:list'] },
    inspect: async () => ['ord:list2:*', 'ord:cnt2:*', 'ord:mny2:*'],
    cascades: ['orders.counts', 'orders.money', 'orders.filterOptions', 'orders.countries'],
    impact: 'low',
  },
  {
    id: 'orders.money',
    label: 'Order money cards (rollup)',
    description:
      'The Orders money cards served from the pre-summed rollup (`ord:money:v{N}:*`). Bumped only when the rollup actually changes; this button is for after editing order totals or the rollup table in SQL.',
    strategy: { kind: 'version', ns: 'ordmoney', orphanPrefixes: ['ord:money'] },
    inspect: async (ctx) => [`ord:money:v${await ctx.version('ordmoney')}:*`],
    impact: 'low',
  },
  {
    id: 'orders.filterOptions',
    label: 'Order filter dropdowns & quick search',
    description:
      'The product / SKU / marketer dropdown options and the navbar quick-search results (`ord:fopt:*`). Keyed by the typed text, so a scan.',
    strategy: { kind: 'pattern', patterns: async () => ['ord:fopt:*'] },
    inspect: async () => ['ord:fopt:*'],
    impact: 'low',
  },
  {
    id: 'orders.countries',
    label: 'Order countries filter',
    description:
      'Which countries have orders, per viewer scope (`ord:countries:*`, 30-day reference tier). Flush after the first order of a new country, or after editing countries directly in SQL.',
    strategy: { kind: 'pattern', patterns: async () => ['ord:countries:*'] },
    inspect: async () => ['ord:countries:*'],
    impact: 'low',
  },
  {
    id: 'qs.tracking',
    label: 'Shipment tracking snippets',
    description:
      'The AWB + carrier sub-status shown on orders (`qs:info:{orderId}`, `qs:awb:{orderId}`) and the tracking timelines (`qs:track:{shipmentId}`). Refreshed by every qs_shipments write; this is for direct SQL edits.',
    strategy: {
      kind: 'pattern',
      patterns: async () => ['qs:info:*', 'qs:awb:*', 'qs:track:*'],
    },
    inspect: async () => ['qs:info:*', 'qs:awb:*', 'qs:track:*'],
    impact: 'low',
  },

  // ── Wallet & invoices ─────────────────────────────────────────────────────
  {
    id: 'wallet',
    label: 'Wallets (balance cards, transaction grids, lifetime totals)',
    description:
      'Every cached wallet read: the balance cards (`wallet:ov:u{id}`), the transaction and order grids (`wallet:t*2:*`), the lifetime totals (`wallet:life:*`) and the country filter. Written by every settle, reset, withdrawal and approval; this is for after editing wallet_txn or wallet_rollup directly in SQL. Deliberately narrower than `wallet:*` - `wallet:reset:lock` is a live lock, not a cache.',
    strategy: {
      kind: 'pattern',
      patterns: async () => [
        'wallet:ov:*',
        'wallet:life:*',
        'wallet:t*',
        'wallet:countries*',
        'wallet:list:*',
      ],
    },
    inspect: async () => ['wallet:ov:*', 'wallet:life:*', 'wallet:t*', 'wallet:countries*'],
    cascades: ['invoices'],
    impact: 'low',
  },
  {
    id: 'traderWallet',
    label: 'Trader wallets (cards, transactions, totals)',
    description:
      'Every cached trader wallet read (`traderw:*`). Written by set-as-paid, refund, reset, withdrawal and review; this is for direct SQL edits.',
    strategy: { kind: 'pattern', patterns: async () => ['traderw:*'] },
    inspect: async () => ['traderw:*'],
    impact: 'low',
  },
  {
    id: 'purchases',
    label: 'Order Purchases (suppliers, orders, wallet, analytics)',
    description:
      'Every cached read of the Order Purchases section (`pur:*`). Every write there refreshes it; this is for direct SQL edits.',
    strategy: { kind: 'pattern', patterns: async () => ['pur:*'] },
    inspect: async () => ['pur:*'],
    impact: 'low',
  },
  {
    id: 'invoices',
    label: 'Invoices / Wallets table',
    description:
      'The /wallets table pages (`inv:list2:*`). Written by every payout, invoice payment and wallet reset; this is for direct SQL edits.',
    strategy: { kind: 'pattern', patterns: async () => ['inv:list2:*', 'inv:v*'] },
    inspect: async () => ['inv:list2:*', 'inv:v*'],
    impact: 'low',
  },

  // ── Admin / audit / account ───────────────────────────────────────────────
  {
    id: 'activitylog',
    label: 'Activity Logs page & log-day counts',
    description:
      'The admin Activity Logs pages and user typeahead (`activitylog:*`) and the per-day log counts (`logs:v1:day:*`). Pure 30s/5m caches - a firehose with no per-write hook.',
    strategy: {
      kind: 'pattern',
      patterns: async () => ['activitylog:*', 'logs:v1:day:*'],
    },
    inspect: async () => ['activitylog:*', 'logs:v1:day:*'],
    impact: 'low',
  },
  {
    id: 'admin.accountManagers',
    label: 'Account-manager list',
    description: 'The account-manager picker (`adm:acctmgr:all`, 24h).',
    strategy: { kind: 'pattern', patterns: async () => ['adm:acctmgr:all'] },
    inspect: async () => ['adm:acctmgr:all'],
    impact: 'low',
  },
  {
    id: 'settings.inHouse',
    label: 'In-house merchants setting',
    description: 'The in-house merchant id list (`cfg:yallahsell-merchants`, 30d).',
    strategy: { kind: 'pattern', patterns: async () => ['cfg:yallahsell-merchants'] },
    inspect: async () => ['cfg:yallahsell-merchants'],
    impact: 'low',
  },

  // ── Blog ──────────────────────────────────────────────────────────────────
  {
    id: 'blog',
    label: 'Blog (public pages, search, ads config)',
    description:
      'Every cached public blog read (`blog:v{N}:*`): feeds, category pages, posts, search, sitemap, ad slots. One version bump.',
    strategy: { kind: 'version', ns: 'blog', orphanPrefixes: ['blog'] },
    inspect: async (ctx) => [`blog:v${await ctx.version('blog')}:*`],
    cascades: ['blog.analytics'],
    impact: 'low',
  },
  {
    id: 'blog.analytics',
    label: 'Blog analytics dashboard',
    description: 'The blog analytics date-range payloads (`blog-analytics:*`, 5m).',
    strategy: { kind: 'pattern', patterns: async () => ['blog-analytics:*'] },
    inspect: async () => ['blog-analytics:*'],
    impact: 'low',
  },
] as const;

/**
 * Keys that live in Redis but are NOT caches: flushing them breaks something.
 * "Everything" must never touch these, and `cache:audit` treats any Redis key that
 * is neither covered by a group above nor listed here as a MISTAKE - a new cache
 * someone forgot to register, or new state someone forgot to classify. That
 * check is what keeps this registry honest as the codebase grows.
 */
export const NON_CACHE_KEYS: ReadonlyArray<{ pattern: string; why: string }> = [
  { pattern: 'ver:*', why: 'Namespace version counters. Deleting one resets it to 0 and resurrects stale generations - flushes BUMP them instead.' },
  { pattern: 'rl:*', why: 'Rate-limit windows (auth, landing, blog). Wiping them lifts every throttle.' },
  { pattern: 'int:seen:*', why: 'Webhook replay protection.' },
  { pattern: 'int:rate:*', why: 'Integration webhook rate windows.' },
  { pattern: 'qs:webhook:rate', why: 'QS webhook rate window.' },
  { pattern: 'qs:cron:lock', why: 'QS cron mutual-exclusion lock.' },
  { pattern: 'qs:scan:*', why: 'QS stock-sync plan chunks held between steps.' },
  { pattern: 'mps:*', why: 'my_products_skus sync cursor + lock.' },
  { pattern: 'fx:sync:slot', why: 'Exchange-rate sync twice-daily slot claim.' },
  { pattern: 'wallet:reset:lock', why: 'Fleet-wide wallet reset lock.' },
  { pattern: 'ordmoney:backfill', why: 'Money-rollup backfill lock.' },
  { pattern: 'activity:seen:*', why: 'Activity consumer dedupe - flushing it would double-write audit rows.' },
  { pattern: 'logstat:*', why: 'Per-day log statistics counters.' },
  { pattern: 'blog:sched:*', why: 'Blog scheduler minute lock.' },
  { pattern: 'blog:rt:*', why: 'Blog realtime visitor counters.' },
  { pattern: 'blog:uv:*', why: 'Blog unique-visitor markers.' },
  { pattern: 'blog:ab:*', why: 'Blog adblock markers.' },
  { pattern: 'blog:idem:*', why: 'Blog publish idempotency keys.' },
  { pattern: 'auth:rot:*', why: 'Refresh-token rotation grace markers.' },
  { pattern: 'auth:pendingRef:*', why: 'Pending referral held between signup steps.' },
  { pattern: 'goauth:state:*', why: 'Google OAuth one-time state.' },
  { pattern: 'access:link:*', why: 'Single-use access links.' },
  { pattern: 'legacy:link:*', why: 'Legacy-app deep-link tokens.' },
  { pattern: '*:job:*', why: 'Export job progress (admin, reports, insights, agents, stock) - its only home is Redis.' },
  { pattern: 'clickshare_database_*', why: 'Not written by this backend (legacy app prefix). Reported so it is never silently wiped.' },
];


const ALL_GROUP: CacheGroup = {
  id: 'all',
  label: 'Everything',
  description:
    'Every cache the system owns: catalog, dashboard lists, permissions, profile snapshots, fee profiles and sell pricing — every group below, unconditionally. Version bumps where possible — atomic and instant regardless of key count. Expect a brief window where reads rebuild from MySQL; the homepage is re-warmed before this returns, so the public storefront is not part of that window.',
  strategy: { kind: 'noop' },
  // Derived, not hand-typed: every top-level id in REGISTERED_GROUPS. A group
  // reachable only as someone else's cascade (e.g. catalog.home under
  // catalog) is still covered — its parent is in this list.
  cascades: REGISTERED_GROUPS.map((g) => g.id),
  rewarm: true,
  nextTags: ['catalog'],
  impact: 'high',
};

export const CACHE_GROUPS: readonly CacheGroup[] = [ALL_GROUP, ...REGISTERED_GROUPS];

export const GROUP_IDS: readonly string[] = CACHE_GROUPS.map((g) => g.id);

export function findGroup(id: string): CacheGroup | undefined {
  return CACHE_GROUPS.find((g) => g.id === id);
}

/**
 * Resolve a group plus everything it cascades into, depth-first, deduped and
 * cycle-safe. A malformed registry (A cascades to B cascades to A) must not
 * hang a request.
 */
export function expandCascades(rootId: string): CacheGroup[] {
  const out: CacheGroup[] = [];
  const seen = new Set<string>();
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const g = findGroup(id);
    if (!g) return;
    out.push(g);
    for (const child of g.cascades ?? []) visit(child);
  };
  visit(rootId);
  return out;
}

/** Every Next.js tag touched by a flush of `rootId` (including cascades). */
export function nextTagsFor(groups: CacheGroup[]): string[] {
  return [...new Set(groups.flatMap((g) => g.nextTags ?? []))];
}

/** Minimal glob: `*` matches any run of characters (including `:`), nothing else is special. */
export function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

/**
 * Which group (if any) would a flush of "Everything" reach this live key through?
 * A key is covered when it matches a group's flush pattern or inspect pattern, or
 * sits under a version group's orphan prefix. `unknown` is a GAP: a cache nobody
 * registered, or state nobody classified in `NON_CACHE_KEYS`.
 */
export async function classifyKey(
  key: string,
  ctx: KeyContext,
): Promise<
  { kind: 'group'; id: string } | { kind: 'state'; why: string } | { kind: 'unknown' }
> {
  for (const st of NON_CACHE_KEYS) {
    if (globToRegExp(st.pattern).test(key)) return { kind: 'state', why: st.why };
  }
  for (const g of REGISTERED_GROUPS) {
    const globs: string[] = [];
    if (g.strategy.kind === 'pattern') globs.push(...(await g.strategy.patterns(ctx)));
    if (g.strategy.kind === 'version') {
      // Exactly the shape `sweepOrphans` deletes: `{prefix}:v{N}:...`. A key that merely
      // starts with the prefix (e.g. `auth:actv:u1` under `auth`) is NOT reached.
      for (const pre of g.strategy.orphanPrefixes) {
        const head = `${pre}:v`;
        if (key.startsWith(head) && /^\d+:/.test(key.slice(head.length))) {
          return { kind: 'group', id: g.id };
        }
      }
    }
    if (g.inspect) globs.push(...(await g.inspect(ctx)));
    for (const glob of globs) {
      if (globToRegExp(glob).test(key)) return { kind: 'group', id: g.id };
    }
  }
  return { kind: 'unknown' };
}
