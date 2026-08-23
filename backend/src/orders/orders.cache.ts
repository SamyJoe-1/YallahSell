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
 * WHY NO VERSIONED NAMESPACE
 * ─────────────────────────────────────────────────────────────────────────────
 * `bumpVersion` earns its keep when invalidation is broad and rare (a role edit
 * touching every user). Orders are the opposite: writes are constant and each
 * one touches exactly one order. Bumping a namespace on every status change
 * would throw away every other agent's list on every click — a stampede
 * generator, not a cache.
 */

/** Reference tier. Tens of rows, read on every order view. */
export const REASONS_KEY = 'cat:reasons:all';
export const REASONS_TTL = 30 * 24 * 60 * 60; // 30d

/** One order document. Invalidated explicitly; the TTL is a backstop. */
export const orderCacheKey = (id: bigint | string): string => `ord:one:${id}`;
export const ORDER_TTL = 60;

/**
 * A page of the queue. The filter signature is IN THE KEY — never the caller's
 * user id, which would shred the hit rate. Scope (whose orders am I allowed to
 * see) is part of the signature because it changes the result set.
 */
export const orderListKey = (signature: string): string =>
  `ord:list:${signature}`;
export const ORDER_LIST_TTL = 30;

/** Per-status counts for the tab bar. The expensive half, and lag-tolerant. */
export const orderCountsKey = (signature: string): string =>
  `ord:counts:${signature}`;
export const ORDER_COUNTS_TTL = 5 * 60;
