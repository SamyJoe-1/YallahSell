/**
 * Cache keys and TTLs for the Wallet section (031).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THE OVERVIEW IS ONE 60s KEY, NOT A VERSIONED NAMESPACE
 * ─────────────────────────────────────────────────────────────────────────────
 * The three cards read from `wallet_rollup` (a single PK row) and one bounded
 * SUM over the owner's open orders. Bundling them behind `wallet:ov:u{id}` at
 * 60s means a user hammering refresh costs one Redis GET, and the loader's two
 * cheap queries run at most once a minute per viewer (doctrine §5.1).
 *
 * The interactive writer — the accountant's approve/hold/reject — `del`s this
 * key on commit, so THAT change is visible immediately. Settlement-driven
 * movement (an order the owner never touched just got delivered) rides the 60s
 * TTL: a balance card a minute behind is a stale label, not a wrong decision,
 * and the wallet is not a work queue where staleness collides two operators.
 *
 * No `bumpVersion`: invalidation is per-user and narrow, which is exactly the
 * case a plain `del` handles and a namespace bump would over-serve.
 */

/** The three cards for one wallet. Loader = rollup row + open-orders SUM. */
export const walletOverviewKey = (userId: bigint | string): string =>
  `wallet:ov:u${userId}`;
export const WALLET_OVERVIEW_TTL = 60;

/**
 * A page of the transaction grid. The filter+scope signature is IN THE KEY,
 * never the raw viewer id (which would shred the hit rate for staff paging
 * many users). 30s — long enough to absorb a page's double render and a quick
 * re-sort, short enough that a just-approved row shows its new status fast.
 */
export const walletListKey = (signature: string): string =>
  `wallet:list:${signature}`;
export const WALLET_LIST_TTL = 30;
