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
 * The two LIFETIME figures on the overview (Total Withdrawn, Total Fees). They
 * grow with the owner's whole history, so they are cached on their own and NOT
 * thrown away by the global wallet-list bump (which fires on every order status
 * move for anybody). The key carries the owner's OWN `wallet_rollup.ver`, which
 * `applyRollupDelta` increments inside the same transaction as every settle,
 * reverse/Reset, withdrawal and approve/hold/reject: so the figures are
 * recomputed exactly when THIS owner's wallet moved, and never otherwise. The
 * TTL only reclaims keys of owners who stopped coming back.
 */
export const walletLifetimeKey = (userId: bigint | string, ver: bigint | number): string =>
  // `r2` = formula revision. The doc is keyed on the rollup version only, so a change
  // to HOW it is computed (r2: Total Fees now includes drop-shipping delivery +
  // call-centre fees) would otherwise keep serving the old document for its full TTL.
  // Bump the revision whenever totalFees/totalWithdrawn change.
  `wallet:life:r2:u${userId}:v${ver}`;
export const WALLET_LIFETIME_TTL = 24 * 60 * 60;

/**
 * A page of the transaction grid. The filter+scope signature is IN THE KEY,
 * never the raw viewer id (which would shred the hit rate for staff paging
 * many users). 30s TTL is the cold-path safety net (catches drift from a
 * missed `del`/`bumpVersion`) — freshness itself comes from
 * {@link WALLET_LIST_NS} being bumped on every write that can change a row's
 * shape or presence (accountant approve/hold/reject, admin delete). Without
 * the version in the key, a bulk action's very next read could still hit the
 * pre-mutation page for up to the full 30s — the versioned namespace is what
 * makes the read "instant" the moment the write commits.
 */
export const WALLET_LIST_NS = 'wallet-list';
export const walletListKey = (version: number, signature: string): string =>
  `wallet:list:v${version}:${signature}`;
export const WALLET_LIST_TTL = 30;
