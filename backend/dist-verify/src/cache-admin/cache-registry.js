"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GROUP_IDS = exports.CACHE_GROUPS = exports.NON_CACHE_KEYS = void 0;
exports.findGroup = findGroup;
exports.expandCascades = expandCascades;
exports.nextTagsFor = nextTagsFor;
exports.globToRegExp = globToRegExp;
exports.classifyKey = classifyKey;
const catalogPrefix = async (ctx) => `catalog:v${await ctx.version('catalog')}`;
const authzPrefix = async (ctx) => `authz:v${await ctx.version('authz')}`;
const authPrefix = async (ctx) => `auth:v${await ctx.version('authz')}`;
const REGISTERED_GROUPS = [
    {
        id: 'catalog',
        label: 'Catalog (everything)',
        description: 'Homepage documents, product lists, counts, facets, search results and section config. One atomic version bump — instant regardless of key count. The homepage is re-warmed immediately so no visitor pays the rebuild.',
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
        description: 'The pre-assembled homepage document per locale (ar/en/ru). Flushing re-warms immediately, so the next visitor still gets a Redis hit rather than a rebuild.',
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
        description: 'Paginated product-list pages and their total counts, keyed by filter fingerprint. Highest key cardinality in the system — one key per distinct filter combination.',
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
        description: 'Category / country / price-range facet values per locale, shown in the product-list filter sidebar.',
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
        description: 'Search suggestions and resolved FULLTEXT id sets, keyed by normalised query. Flush after re-indexing or editing product titles.',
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
        description: 'The configured homepage rails (which section, which order, which titles). Cascades to the homepage documents that are built from it.',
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
        description: 'The merchant → referrer map settlement checks before looking for an affiliate commission. Registration refreshes it by itself; flush after editing users.referred_by directly in SQL, or a referred merchant keeps earning nothing for up to a minute per server.',
        strategy: {
            kind: 'pattern',
            patterns: async () => ['aff:referrals'],
        },
        impact: 'low',
    },
    {
        id: 'agency',
        label: 'Agencies · members, branding, contact',
        description: 'Agency member lists, the public branded-page lookup and the sidebar contact phone. A membership change already bumps the namespace. Flush after editing users.agency_id or agencies directly in SQL, otherwise an agency keeps seeing the old merchant set until the 24h TTL.',
        strategy: { kind: 'version', ns: 'agency', orphanPrefixes: ['agency:members', 'agency:brand', 'agency:contact'] },
        impact: 'medium',
    },
    {
        id: 'subs',
        label: 'Agency subscriptions',
        description: 'The staff list and each agency subscription card. Every write bumps the namespace; days-left, expired and can-pay are computed per request and never cached.',
        strategy: { kind: 'version', ns: 'subs', orphanPrefixes: ['subs'] },
        impact: 'low',
    },
    {
        id: 'catalog.products',
        label: 'Products',
        description: 'Products are cached embedded inside homepage documents, list pages and search results — there is no per-product key today, so flushing one product cascades to the groups that contain it. Give an id to flush one product, or leave it empty to flush all product-bearing caches.',
        strategy: { kind: 'noop' },
        itemKeys: async () => [],
        cascades: ['catalog.home', 'catalog.lists', 'catalog.search'],
        rewarm: true,
        nextTags: ['catalog'],
        impact: 'medium',
    },
    {
        id: 'catalog.categories',
        label: 'Categories',
        description: 'Categories appear in facets, homepage rails and list filters. Flushing one category cascades to those groups; there is no per-category key today.',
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
        description: 'Open expiry batches per product (perishable:batches:{productId}). Rebuilt from MySQL on the next read.',
        strategy: { kind: 'pattern', patterns: async () => ['perishable:batches:*'] },
        itemKeys: async (id) => [`perishable:batches:${id}`],
        impact: 'low',
    },
    {
        id: 'authz',
        label: 'Permissions (all users)',
        description: "Every user's effective permission set AND every cached me() snapshot — they share one namespace version because me() embeds permissions. Use after editing roles, role_permissions or the permissions table directly in SQL.",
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
        description: 'Cached me() responses AND profile-page snapshots, leaving permission sets warm. Use after editing users rows (name, status, avatar, handle, social links) without touching roles.',
        strategy: {
            kind: 'pattern',
            patterns: async (ctx) => [
                `${await authPrefix(ctx)}:me:*`,
                `${await authPrefix(ctx)}:profile:*`,
                'auth:actv:u*',
            ],
        },
        impact: 'low',
    },
    {
        id: 'user',
        label: 'One user (permissions + profile)',
        description: 'Genuinely per-item: all three keys carry the user id, so flushing user 42 touches exactly three keys and nobody else is affected. This is the surgical one.',
        strategy: { kind: 'noop' },
        itemKeys: async (id, ctx) => [
            `${await authzPrefix(ctx)}:perms:u${id}`,
            `${await authPrefix(ctx)}:me:u${id}`,
            `${await authPrefix(ctx)}:profile:u${id}`,
        ],
        impact: 'low',
    },
    {
        id: 'admin',
        label: 'Dashboard lists & counts',
        description: 'Every cached admin READ: the users, roles, permissions, products, countries, lanes, categories, collections, banners and archive lists, their single-record fetches, the option lists behind the form pickers, and the row counts. One atomic version bump. Every admin write already bumps this namespace, so this button is for the case where the database was edited directly in SQL.',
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
    {
        id: 'finance.profileFees',
        label: 'Fee profiles',
        description: 'The per-country fee price lists, cached as ONE document holding the whole table (a few hundred rows). Flush after editing profile_fees directly in SQL — the dashboard already flushes it on every save. Rebuild is a single indexed query, so this is as cheap as a flush gets.',
        strategy: {
            kind: 'pattern',
            patterns: async () => ['finance:pfees:all:v5'],
        },
        inspect: async () => ['finance:pfees:all:v5'],
        impact: 'low',
    },
    {
        id: 'pricing.sell',
        label: 'Up-sell & cross-sell pricing',
        description: "What an up-sell or a cross-sell costs (035): the per-country floor and auto amounts as ONE document, plus one entry per (owner, SKU) configured price. Both are invalidated on every save from the Pricing dialog and the country fees form, so this button is for after editing country_fees or product_sell_prices directly in SQL. Bumping the version also orphans every order picker page, which is deliberate — the picker's key carries none of this configuration, and without the bump a newly-priced product would not appear in it for up to six hours.",
        strategy: {
            kind: 'pattern',
            patterns: async () => [
                'pricing:sellrules:all',
                'sell:price:*',
                'sell:primary:*',
            ],
        },
        inspect: async () => ['pricing:sellrules:all', 'sell:price:*', 'sell:primary:*'],
        impact: 'low',
    },
    {
        id: 'pricing.sellPicker',
        label: 'Order product picker',
        description: "Every cached page of the order picker (Add primary / Up-sell / Cross-sell). Its key is the filter signature and carries none of the pricing configuration, so a newly-priced or newly-linked product would otherwise stay invisible in it for up to six hours. One atomic version bump — instant regardless of key count.",
        strategy: {
            kind: 'version',
            ns: 'sellcfg',
            orphanPrefixes: ['ord:picker', 'ord:picker:s2'],
        },
        inspect: async (ctx) => [`ord:picker:v${await ctx.version('sellcfg')}:*`],
        impact: 'low',
    },
    {
        id: 'geo',
        label: 'Geography (countries, dial codes, cities, areas)',
        description: 'The country picker behind every market-scoped form (integrations, landing pages), the country dial-code + flag list behind every phone field, and the city/area address pickers. Reference tier — a 30-day TTL and no per-write invalidation on the seed path, so this is the button to press after editing countries, cities or areas (flag_svg, phone_code, names, sort order) directly in SQL. Rebuild is one indexed query per list, lazily on next form open.',
        strategy: {
            kind: 'pattern',
            patterns: async () => ['geo:countries', 'geo:countries:*', 'geo:dialcodes', 'geo:cities:*', 'geo:areas:*'],
        },
        inspect: async () => ['geo:countries', 'geo:dialcodes', 'geo:cities:*', 'geo:areas:*'],
        impact: 'low',
    },
    {
        id: 'orders.agents',
        label: 'Order "Assign" agent list',
        description: 'The operator directory behind the Orders → Assign picker (every active user holding an order-handling role — agent, supervisor). ONE document, 24h TTL. It is invalidated automatically whenever a user is created, edited, activated or has their roles changed, so this button is only for after editing users, user_roles or roles directly in SQL. Rebuild is a single indexed query on next open.',
        strategy: {
            kind: 'pattern',
            patterns: async () => ['ord:agents:all'],
        },
        inspect: async () => ['ord:agents:all'],
        impact: 'low',
    },
    {
        id: 'orders.counts',
        label: 'Order list counts',
        description: 'The per-filter row totals on the Orders list and the section signal badges (`ord:counts:v{N}:*`). Bumped by every order write that moves a status bucket; this button is for after editing orders directly in SQL. One atomic version bump.',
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
        description: 'The per-order estimated/actual profit or fees shown in the Orders table (`ord:fin:{id}`). Refreshed automatically by every item/status/client edit and by every fee-profile save; this button is for after editing orders, fee profiles or country fees directly in SQL. One atomic version bump.',
        strategy: {
            kind: 'version',
            ns: 'orderfin',
            orphanPrefixes: ['ord:fin'],
        },
        inspect: async () => ['ord:fin:*'],
        impact: 'low',
    },
    {
        id: 'orders.feeProfiles',
        label: 'Order fee-profile resolution',
        description: 'The resolved call-center / logistic / full-operation fee profile per (country, operation) — `ord:fprof:{country}:{op}`, consumed on every order price computation. Reference tier, no version segment; flush after editing profile_fees or integration_fee_profile rows in SQL.',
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
        description: 'The whole order status-change reason table as one document (`cat:reasons:all`, 30-day TTL). Flush after editing the reasons table in SQL.',
        strategy: {
            kind: 'pattern',
            patterns: async () => ['cat:reasons:all'],
        },
        inspect: async () => ['cat:reasons:all'],
        impact: 'low',
    },
    {
        id: 'reports',
        label: 'Reports & analytics',
        description: 'Every cached /reports payload — one key per filter signature (`rpt:v{N}:{sig}`). Bumped by every order write that moves a status bucket, so this is for after a direct SQL edit. One atomic version bump regardless of key count.',
        strategy: {
            kind: 'version',
            ns: 'reports',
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
        description: 'Every cached /insights payload — one key per filter signature (`ins:v{N}:{sig}`). Its own namespace beside Reports because a logged CALL invalidates this and not that; bumped by every order status write and every contact, so this button is for after a direct SQL edit. One atomic version bump regardless of key count.',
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
        description: 'Every cached /agents-performance payload — one key per filter signature (`agp:v{N}:{sig}`). Its own namespace beside Reports/Insights for the same reason: a logged CALL invalidates this and not Reports. Bumped by every order status write, every agent assignment and every contact; this button is for after a direct SQL edit. One atomic version bump regardless of key count.',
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
        description: 'Every cached /operation-performance card set and table page (`opp:v{O}:r{R}:{sig}`, `oppt:v{O}:r{R}:…`). Keys carry BOTH this version and the reports one; this namespace is bumped by every order write (dispatch advances and assignments included), so this button is for after a direct SQL edit. One atomic version bump regardless of key count.',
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
    {
        id: 'integrations',
        label: 'Integrations (per-merchant lists)',
        description: "Each merchant's Stores → Integrations list as one document (`cat:int:v{N}:user:{id}:{pii|nopii}`). Invalidated on every integration create/edit/delete; this button is for after a direct SQL edit. One atomic version bump. Does NOT touch `int:seen:*` — those are intake de-duplication markers and must not be cleared.",
        strategy: {
            kind: 'version',
            ns: 'int',
            orphanPrefixes: ['cat:int'],
        },
        inspect: async (ctx) => [`cat:int:v${await ctx.version('int')}:*`],
        impact: 'low',
    },
    {
        id: 'landing',
        label: 'Landing pages',
        description: "Every landing-page cache: the public composed payloads (`cat:lp:v{N}:page:{slug}`), each seller's builder list (`cat:lp:v{N}:user:{id}`), and the unversioned picker lists (`cat:lp:fees`, `cat:lp:countries`). A scan-and-delete over the whole `cat:lp:` prefix, so it catches the versioned and unversioned keys in one pass.",
        strategy: {
            kind: 'pattern',
            patterns: async () => ['cat:lp:*'],
        },
        inspect: async () => ['cat:lp:*'],
        impact: 'low',
    },
    {
        id: 'notifications.prefs',
        label: 'Notification preferences',
        description: "Per-user notification preference documents (`notif:prefs:u{id}`, 24h TTL, invalidated on save). Flush after editing notification_preferences in SQL. Does NOT touch `notif:sweep:lock`, which is a cron mutex, not a cache.",
        strategy: {
            kind: 'pattern',
            patterns: async () => ['notif:prefs:u*'],
        },
        inspect: async () => ['notif:prefs:u*'],
        impact: 'low',
    },
    {
        id: 'user.labels',
        label: 'Actor name lookups',
        description: 'The tiny "who did this" caches behind order logs and audit trails — display name (`user:label:{id}`) and handle (`user:uname:{id}`). Pure 24h TTL, no per-write invalidation, so this is the button to press after a user is renamed and the old name is still showing in the timelines.',
        strategy: {
            kind: 'pattern',
            patterns: async () => ['user:label:*', 'user:uname:*'],
        },
        inspect: async () => ['user:label:*', 'user:uname:*'],
        impact: 'low',
    },
    {
        id: 'orders.feeWaiver',
        label: 'Free-of-fees flag',
        description: 'Per-account "is the free-of-fees grant on?" boolean (`feewaiver:on:{userId}`), 24h TTL, dropped on the admin save and when the last free slot is used. Only gates whether order creation tries to take a slot; the decision itself is made under a row lock in the database.',
        strategy: {
            kind: 'pattern',
            patterns: async () => ['feewaiver:on:*'],
        },
        inspect: async () => ['feewaiver:on:*'],
        impact: 'low',
    },
    {
        id: 'orders.documents',
        label: 'Order view page (document, timeline, money badge, tracking)',
        description: 'Everything the order VIEW page reads: the cached order document (`ord:one:{id}` - products, client, calls, status, and the names it embeds from products, stores, geo and users), its timeline (`act:feed:order:{id}`), the money badge (`ord:fin:{id}`) and the tracking snippet (`qs:info:{id}`). Give an order id to flush just that order; leave it empty to flush every order. Use after editing orders, order_items, order_contacts, product titles, stores or users directly in SQL. The document is flushed by one version bump (each copy reads as stale and rebuilds on the next open), the rest by scan.',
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
        description: 'Every cached order timeline (`act:feed:order:{id}`). Dropped automatically the moment an activity row for the order lands in MySQL; this button is for rows inserted or edited directly in SQL.',
        strategy: { kind: 'pattern', patterns: async () => ['act:feed:*'] },
        inspect: async () => ['act:feed:*'],
        impact: 'low',
    },
    {
        id: 'orders.queue',
        label: 'Order queue (list pages, counts, money cards, search)',
        description: 'The Orders table pages (`ord:list2:*`), the status-tab counts (`ord:cnt2:*`), the money cards (`ord:money:*`, `ord:mny2:*`), the filter dropdown options (`ord:fopt:*`) and the visible-countries list (`ord:countries:*`). Every order write refreshes these automatically; this button is for after editing orders directly in SQL. Flushed by version bumps - atomic, no scan except the small option lists.',
        strategy: { kind: 'version', ns: 'ordlist', orphanPrefixes: ['ord:list'] },
        inspect: async () => ['ord:list2:*', 'ord:cnt2:*', 'ord:mny2:*'],
        cascades: ['orders.counts', 'orders.money', 'orders.filterOptions', 'orders.countries'],
        impact: 'low',
    },
    {
        id: 'orders.money',
        label: 'Order money cards (rollup)',
        description: 'The Orders money cards served from the pre-summed rollup (`ord:money:v{N}:*`). Bumped only when the rollup actually changes; this button is for after editing order totals or the rollup table in SQL.',
        strategy: { kind: 'version', ns: 'ordmoney', orphanPrefixes: ['ord:money'] },
        inspect: async (ctx) => [`ord:money:v${await ctx.version('ordmoney')}:*`],
        impact: 'low',
    },
    {
        id: 'orders.filterOptions',
        label: 'Order filter dropdowns & quick search',
        description: 'The product / SKU / marketer dropdown options and the navbar quick-search results (`ord:fopt:*`). Keyed by the typed text, so a scan.',
        strategy: { kind: 'pattern', patterns: async () => ['ord:fopt:*'] },
        inspect: async () => ['ord:fopt:*'],
        impact: 'low',
    },
    {
        id: 'orders.countries',
        label: 'Order countries filter',
        description: 'Which countries have orders, per viewer scope (`ord:countries:*`, 30-day reference tier). Flush after the first order of a new country, or after editing countries directly in SQL.',
        strategy: { kind: 'pattern', patterns: async () => ['ord:countries:*'] },
        inspect: async () => ['ord:countries:*'],
        impact: 'low',
    },
    {
        id: 'qs.tracking',
        label: 'Shipment tracking snippets',
        description: 'The AWB + carrier sub-status shown on orders (`qs:info:{orderId}`, `qs:awb:{orderId}`) and the tracking timelines (`qs:track:{shipmentId}`). Refreshed by every qs_shipments write; this is for direct SQL edits.',
        strategy: {
            kind: 'pattern',
            patterns: async () => ['qs:info:*', 'qs:awb:*', 'qs:track:*'],
        },
        inspect: async () => ['qs:info:*', 'qs:awb:*', 'qs:track:*'],
        impact: 'low',
    },
    {
        id: 'wallet',
        label: 'Wallets (balance cards, transaction grids, lifetime totals)',
        description: 'Every cached wallet read: the balance cards (`wallet:ov:u{id}`), the transaction and order grids (`wallet:t*2:*`), the lifetime totals (`wallet:life:*`) and the country filter. Written by every settle, reset, withdrawal and approval; this is for after editing wallet_txn or wallet_rollup directly in SQL. Deliberately narrower than `wallet:*` - `wallet:reset:lock` is a live lock, not a cache.',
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
        id: 'invoices',
        label: 'Invoices / Wallets table',
        description: 'The /wallets table pages (`inv:list2:*`). Written by every payout, invoice payment and wallet reset; this is for direct SQL edits.',
        strategy: { kind: 'pattern', patterns: async () => ['inv:list2:*', 'inv:v*'] },
        inspect: async () => ['inv:list2:*', 'inv:v*'],
        impact: 'low',
    },
    {
        id: 'activitylog',
        label: 'Activity Logs page & log-day counts',
        description: 'The admin Activity Logs pages and user typeahead (`activitylog:*`) and the per-day log counts (`logs:v1:day:*`). Pure 30s/5m caches - a firehose with no per-write hook.',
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
    {
        id: 'blog',
        label: 'Blog (public pages, search, ads config)',
        description: 'Every cached public blog read (`blog:v{N}:*`): feeds, category pages, posts, search, sitemap, ad slots. One version bump.',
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
];
exports.NON_CACHE_KEYS = [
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
const ALL_GROUP = {
    id: 'all',
    label: 'Everything',
    description: 'Every cache the system owns: catalog, dashboard lists, permissions, profile snapshots, fee profiles and sell pricing — every group below, unconditionally. Version bumps where possible — atomic and instant regardless of key count. Expect a brief window where reads rebuild from MySQL; the homepage is re-warmed before this returns, so the public storefront is not part of that window.',
    strategy: { kind: 'noop' },
    cascades: REGISTERED_GROUPS.map((g) => g.id),
    rewarm: true,
    nextTags: ['catalog'],
    impact: 'high',
};
exports.CACHE_GROUPS = [ALL_GROUP, ...REGISTERED_GROUPS];
exports.GROUP_IDS = exports.CACHE_GROUPS.map((g) => g.id);
function findGroup(id) {
    return exports.CACHE_GROUPS.find((g) => g.id === id);
}
function expandCascades(rootId) {
    const out = [];
    const seen = new Set();
    const visit = (id) => {
        if (seen.has(id))
            return;
        seen.add(id);
        const g = findGroup(id);
        if (!g)
            return;
        out.push(g);
        for (const child of g.cascades ?? [])
            visit(child);
    };
    visit(rootId);
    return out;
}
function nextTagsFor(groups) {
    return [...new Set(groups.flatMap((g) => g.nextTags ?? []))];
}
function globToRegExp(glob) {
    const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`);
}
async function classifyKey(key, ctx) {
    for (const st of exports.NON_CACHE_KEYS) {
        if (globToRegExp(st.pattern).test(key))
            return { kind: 'state', why: st.why };
    }
    for (const g of REGISTERED_GROUPS) {
        const globs = [];
        if (g.strategy.kind === 'pattern')
            globs.push(...(await g.strategy.patterns(ctx)));
        if (g.strategy.kind === 'version') {
            for (const pre of g.strategy.orphanPrefixes) {
                const head = `${pre}:v`;
                if (key.startsWith(head) && /^\d+:/.test(key.slice(head.length))) {
                    return { kind: 'group', id: g.id };
                }
            }
        }
        if (g.inspect)
            globs.push(...(await g.inspect(ctx)));
        for (const glob of globs) {
            if (globToRegExp(glob).test(key))
                return { kind: 'group', id: g.id };
        }
    }
    return { kind: 'unknown' };
}
//# sourceMappingURL=cache-registry.js.map