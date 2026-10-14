import type { CacheService } from '../cache/cache.service';
/**
 * Cache keys and TTLs for the Orders section.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THIS SECTION DELIBERATELY DEPARTS FROM DOCTRINE §5.1's COMBINATORIAL TIER
 * ─────────────────────────────────────────────────────────────────────────────
 * §5.1 puts filtered lists at 6h, and that is right for a catalog whose rows
 * change weekly. It is WRONG here, and shipping it would be a real bug rather
 * than a stale label:
 *
 *     The order list is a work queue. Call-centre agents pull from it live. A
 *     six-hour document means two agents ring the same customer, and the second
 *     one hears "you people already called me".
 *
 * So the list gets 30 seconds — long enough to absorb a burst of refreshes and
 * the double-render of a page load, short enough that nobody works a stale
 * queue. The DEFENCE against load is `idx_orders_queue`, not the TTL: the list
 * query is an index range scan with no join, and it stays one at ten million
 * rows.
 *
 * The COUNTS are the expensive half — a count per status tab — and they
 * tolerate lag, so they get their own key at 5 minutes. Splitting them is what
 * lets the list stay near-live without paying for aggregates every 30 seconds.
 *
 * The single order document gets 60s and is `del`-invalidated on EVERY write,
 * so its TTL only ever backstops a missed invalidation (doctrine: freshness
 * comes from invalidation, TTL only bounds the damage).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THE LIST HAS NO VERSIONED NAMESPACE (BUT THE COUNTS DO)
 * ─────────────────────────────────────────────────────────────────────────────
 * `bumpVersion` earns its keep when invalidation is broad and rare (a role edit
 * touching every user). The order LIST is the opposite: writes are constant and
 * each one touches exactly one order. Bumping a namespace on every status
 * change would throw away every other agent's list on every click — a stampede
 * generator, not a cache. The list's 30s TTL refreshes it fast enough on its
 * own; the single-order doc is `del`-invalidated by id.
 *
 * The COUNTS cannot be point-invalidated: the key is a filter signature, not an
 * order id, so "order 42 just moved" tells you nothing about which of the
 * unbounded count keys it was summed into. And a stale count is WRONG, not just
 * old — "table empty, card says 1 pending" is this exact failure. So the counts
 * key alone is version-namespaced (`ORDER_COUNTS_NS`): every write that moves an
 * order between status buckets (transition, reset, back-to-pending, create,
 * import, archive/restore) ends in `cache.bumpVersion(ORDER_COUNTS_NS)` — one
 * INCR, orphaned keys expire on their TTL, no wildcard scan. It is one key per
 * signature re-derived by one grouped index scan, single-flighted, so a bump is
 * cheap even fleet-wide.
 */

/** Reference tier. Tens of rows, read on every order view. */
export const REASONS_KEY = 'cat:reasons:all';
export const REASONS_TTL = 30 * 24 * 60 * 60; // 30d

/** One order document. Invalidated explicitly; the TTL is a backstop. */
export const orderCacheKey = (id: bigint | string): string => `ord:one:${id}`;
export const ORDER_TTL = 60;

/**
 * The queue's per-row money badge (final price is separate): the estimated /
 * actual profit, or the fees owed. One slim key per order so the list reads a
 * page with ONE MGET and only recomputes the rows whose key is gone.
 *
 * Invalidated at EXACTLY the sites that drop `orderCacheKey` (every item add /
 * edit / remove, every status move, every client edit) — they delete both in
 * one call. The 24h TTL only bounds a missed invalidation and a country-fee
 * change (the pre-delivery estimate reads the live rate).
 */
export const orderFinKey = (id: bigint | string): string => `ord:fin:${id}`;
export const ORDER_FIN_TTL = 24 * 60 * 60;

/**
 * The badge depends on the fee PROFILE (its Payment flag and its rates), which
 * no order write touches — so a per-order DEL can never refresh it. Every
 * profile save/delete bumps this namespace instead; an entry stores the version
 * it was built under and reads as a miss when it no longer matches.
 */
export const ORDER_FIN_NS = 'orderfin';

/**
 * A page of the queue. The filter signature AND the list version are IN THE
 * KEY — the version is bumped by every status-moving write so the next list
 * fetch misses the cache and reads fresh data. Old keys expire by their 30s
 * TTL (no wildcard scan). The caller's user id is never in the key — it would
 * shred the hit rate; scope is part of the signature instead.
 */
export const ORDER_LIST_NS = 'ordlist';
export const orderListKey = (version: number, signature: string): string =>
  `ord:list:v${version}:${signature}`;
export const ORDER_LIST_TTL = 30;

/**
 * Per-status counts for the tab bar. The expensive half, and lag-tolerant —
 * hence the 5m TTL, which now only backstops a missed bump. Freshness comes
 * from `bumpVersion(ORDER_COUNTS_NS)` on every bucket-moving write; see the
 * header note.
 */
export const ORDER_COUNTS_NS = 'ordcounts';

/**
 * The Reports section's cache namespace (see ReportsService — kept as the bare
 * literal there too, to avoid a module dependency for one 7-char string).
 * Every order write that moves a status bucket bumps THIS beside
 * `ORDER_COUNTS_NS`: the reports payload is a per-filter aggregate keyed on a
 * signature that contains no order id, so it cannot be point-invalidated — one
 * INCR orphans every stale report at once, no wildcard scan (doctrine §5.1).
 * Its own 6h TTL is the backstop, not the freshness mechanism.
 */
export const REPORTS_CACHE_NS = 'reports';

/**
 * The Insights section's cache namespace (see InsightsService).
 *
 * SEPARATE FROM `reports` on purpose. Insights counts CONTACTS as well as
 * orders, so a logged call changes the calls card, the answer rate, the
 * leaderboard and the heat map even when the order never leaves `pending` —
 * a write that changes nothing at all on Reports. Bumping one namespace for
 * both would throw away every cached money report on every phone call.
 *
 * So: every site that bumps `REPORTS_CACHE_NS` bumps this too, and
 * `logContact` bumps THIS ONE ALONE.
 */
export const INSIGHTS_CACHE_NS = 'insights';

/**
 * The Agent performance section's cache namespace (see AgentsPerformanceService).
 *
 * Same two-bump pattern as `INSIGHTS_CACHE_NS`: every site that bumps
 * `REPORTS_CACHE_NS` bumps this too, and `logContact` bumps it ALONE — a call
 * logged against an order that stays `pending` still moves this page's answer
 * rate and per-agent rows.
 */
export const AGENT_PERF_CACHE_NS = 'agentperf';
export const orderCountsKey = (version: number, signature: string): string =>
  `ord:counts:v${version}:${signature}`;
export const ORDER_COUNTS_TTL = 5 * 60;

/**
 * The money cards (Revenue / Earnings / Returns) on /orders — namespace bumped
 * by `OrderMoneyRollupService` ONLY when a flush actually moved a rollup row
 * (and by its daily reconcile only on drift). Freshness is that bump; the TTL
 * just reclaims the combinatorial keyspace (one key per filter combination),
 * hence the 6h tier. Display only — never a mutation decision.
 */
export const ORDER_MONEY_NS = 'ordmoney';
export const orderMoneyKey = (version: number, signature: string): string =>
  `ord:money:v${version}:${signature}`;
export const ORDER_MONEY_TTL = 6 * 60 * 60;

/**
 * The assignable-operators list for the Assign dialog.
 *
 * Identity tier (§5.1): the staff directory changes a handful of times a
 * month, this is read only when a supervisor opens the Assign picker, and it
 * is the SAME list for every supervisor — so one un-keyed 24h document, not
 * one per viewer. Invalidated by nothing today (a new agent shows up within
 * the day); wire a `del` here from the role-assignment endpoint if that lag
 * ever needs closing.
 */
export const ORDER_AGENTS_KEY = 'ord:agents:all';
export const ORDER_AGENTS_TTL = 24 * 60 * 60;

/**
 * The queue's server-searched filter option lists — Marketer, Product, SKU.
 *
 * Keyed on the NORMALISED query string (lower-cased, trimmed), not the caller:
 * "blue mug" typed by two agents is one lookup. 5 minutes — long enough that a
 * typeahead round-tripping the same prefix twice hits Redis, short enough that
 * a product renamed today shows up in the filter within the coffee break.
 * `'*'` is the empty-query bucket (the list shown before anyone types).
 */
export const orderFilterOptKey = (kind: string, q: string): string =>
  `ord:fopt:${kind}:${q || '*'}`;
export const ORDER_FILTER_OPT_TTL = 5 * 60;

/**
 * The versioned namespace for SELL CONFIGURATION — merchant cross-sell links
 * (`product_links`) and merchant prices (`product_sell_prices`), both added in
 * migration 024.
 *
 * ▲ ANY write to either table MUST end in
 *   `SellPriceService.invalidateConfig(...)`, which bumps this. The picker's
 *   own 6h result cache keys on a filter signature that contains NONE of this
 *   configuration, so without the bump a merchant handed a new cross-sell
 *   price would not see the product appear in his picker for up to six hours —
 *   and nobody would connect the two symptoms. A version bump orphans every
 *   picker key at once, with no wildcard scan (§5.1).
 *
 * It lives HERE, beside the other cache keys, rather than on either service:
 * the picker reads it and SellPriceService bumps it, and hanging it off either
 * one would make the two import each other in a cycle — which TypeScript
 * compiles happily and Nest then resolves to `undefined` at runtime, turning
 * the key into `ver:undefined` and silently disabling the invalidation this
 * constant exists to guarantee.
 */
export const SELL_CFG_NS = 'sellcfg';

/**
 * The fee-profile picker on the create form and the import wizard.
 *
 * Reference tier (§5.1): profile_fees holds tens of rows and changes when a
 * contract is renegotiated — a few times a year. Keyed by (country, operation)
 * because that is exactly the filter, and 30d because the TTL is not the
 * freshness mechanism here; `profile-fees.manage` writes are what should
 * invalidate it, and a stale label on a picker for up to a day is the entire
 * downside if one is ever missed.
 */
export const orderFeeProfileKey = (countryId: number, operation: string): string =>
  `ord:fprof:${countryId}:${operation}`;
export const ORDER_FEE_PROFILE_TTL = 30 * 24 * 60 * 60;

/**
 * Countries that have at least one live order — the sidebar's "All Orders"
 * sub-toggler. Reference tier, and then some: the set only ever GROWS, and
 * only when an order lands in a country nobody had ordered from yet — a handful
 * of times a year. So 30d, and freshness is invalidation, not the TTL.
 *
 * Two scopes, because visibility differs: `all` for `orders.viewAll`, and one
 * `u:<id>` key per scoped viewer (a merchant sees only countries HE ordered
 * in; an agent only those of orders handed to them).
 *
 * Invalidation = `noteOrderCountry` on every order-creating path (create,
 * import, integration intake) and `noteOrderAssignee` on assign. It is NOT a
 * `bumpVersion`: a bump on every create would rebuild the set 100k times a day
 * to learn nothing. It DELs the writer's own scoped key (one cheap DEL) and
 * the `all` key only if the country is genuinely new to it.
 */
export const orderCountriesKey = (scope: string): string => `ord:countries:${scope}`;
export const ORDER_COUNTRIES_TTL = 30 * 24 * 60 * 60;

export async function noteOrderCountry(
  cache: CacheService,
  countryId: number,
  merchantId: bigint | string,
): Promise<void> {
  await cache.del(orderCountriesKey(`u:${merchantId}`));
  const all = await cache.get<number[]>(orderCountriesKey('all'));
  if (all && !all.includes(countryId)) await cache.del(orderCountriesKey('all'));
}

/** An order handed to an operator changes THEIR scoped set. */
export async function noteOrderAssignee(
  cache: CacheService,
  agentId: bigint | null,
): Promise<void> {
  if (agentId !== null) await cache.del(orderCountriesKey(`u:${agentId}`));
}
