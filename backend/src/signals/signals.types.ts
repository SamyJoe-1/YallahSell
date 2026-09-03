/**
 * SECTION SIGNALS — the red "N new" counter beside a sidebar toggler and beside
 * a list page's heading.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE ONE RULE
 * ─────────────────────────────────────────────────────────────────────────────
 * A signal is recorded when something arrives in a section FROM OUTSIDE THE
 * STAFF. A row created by a staff member from the dashboard is not news to the
 * staff — they are the ones who created it, and a badge that counts your own
 * clicks is a badge people learn to ignore.
 *
 * That single rule is what the owner asked for ("in case its created by admin
 * so no need for that"), and it is deliberately expressed ONCE, here, rather
 * than as three separate per-section conditions scattered across three emit
 * sites that would drift.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY "STAFF" IS A PERMISSION AND NOT A ROLE
 * ─────────────────────────────────────────────────────────────────────────────
 * `staffGrants` below is the set of keys that let somebody create this kind of
 * row AS STAFF. Checking the role key instead (`roleKey === 'admin'`) would be
 * wrong the first time somebody makes a custom role, and there are nine roles
 * today with more coming. The permission set is already a Redis GET
 * (AuthzService), already the authority everywhere else, and it answers the
 * actual question: "did this person act with the staff grant, or through the
 * outside door?"
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHO SEES THE BADGE
 * ─────────────────────────────────────────────────────────────────────────────
 * `audience` mirrors the notification vocabulary's own AUDIENCE table for the
 * matching type, on purpose — a badge that lights up for a section whose list
 * page the viewer cannot open is a broken promise, and two different answers to
 * "who may know about a new user" is how one of them ends up wrong:
 *
 *     user     users.view       ← same key as notification `user.registered`
 *     product  products.manage  ← same key as `product.created`. NOT
 *                                 products.view: merchants hold that one (it is
 *                                 the BROWSE grant), and telling every merchant
 *                                 about every other merchant's product is the
 *                                 exact leak the notification types file warns
 *                                 about in its own words.
 *     order    orders.viewAll   ← same key as `order.created`
 */

/** The sections that carry a counter. Closed — the column is a VARCHAR. */
export type SignalSection = 'user' | 'product' | 'order';

export const SIGNAL_SECTIONS: readonly SignalSection[] = [
  'user',
  'product',
  'order',
] as const;

/**
 * How the thing got in. Stored for incident reading, never queried by — the
 * badge counts rows, it does not filter them.
 *
 *   signup       the public register form
 *   google       OAuth sign-up
 *   legacy       a V1 account's first login on the new stack
 *   merchant     a signed-in merchant used a request/self-serve path
 *   integration  a webhook from a merchant's storefront; nobody was signed in
 */
export type SignalOrigin =
  | 'signup'
  | 'google'
  | 'legacy'
  | 'merchant'
  | 'integration';

export interface SectionSpec {
  /** Permission required to SEE this counter at all. */
  readonly audience: string;
  /**
   * Holding ANY of these means the actor created the row as staff ⇒ no signal.
   * Empty would mean "every arrival counts", which no section wants.
   */
  readonly staffGrants: readonly string[];
}

export const SECTION_SPEC: Record<SignalSection, SectionSpec> = {
  // `users.manage` is the create-a-user-from-the-dashboard grant. A sign-up
  // has no actor at all, so this arm never even runs for the live path — it is
  // here so that the day an admin-created user is routed through `record()` by
  // mistake, the rule catches it instead of the emit site having to remember.
  user: { audience: 'users.view', staffGrants: ['users.manage'] },

  // `products.manage` is the staff create/edit grant; a merchant holds
  // `products.request` instead and goes through the same mutation with
  // `isMerchant` true (see AdminResolver.adminSaveProduct). So the two doors
  // into one mutation are told apart by exactly the key that distinguishes
  // them — not by a second flag that could disagree with the first.
  product: { audience: 'products.manage', staffGrants: ['products.manage'] },

  // Orders have TWO staff doors — the single-order form (`orders.create`) and
  // the bulk importer (`orders.import`) — and a role can hold one without the
  // other (see roles.mjs: an agent may type an order but not push a file). Both
  // are staff acts, so both suppress the badge.
  order: {
    audience: 'orders.viewAll',
    staffGrants: ['orders.create', 'orders.import'],
  },
};

/**
 * The rolling window, in hours. The owner said 48.
 *
 * A window and not "since you last looked" alone: without it, a section nobody
 * has ever acknowledged would show a counter accumulated since the table was
 * created, which is not "new" by any reading. With it, an arrival ages out on
 * its own and the badge returns to zero even if nobody ever clicks dismiss.
 */
export const SIGNAL_WINDOW_HOURS = 48;

/**
 * The badge renders "99+" past this. Counting further is work nobody reads —
 * the difference between 400 and 4,000 new orders does not change what the
 * viewer does, and it is the cap that makes the count query O(1). Identical
 * reasoning (and identical value) to NotificationsService.UNREAD_CAP.
 */
export const SIGNAL_CAP = 99;

/**
 * How long a signal row survives. The badge only ever looks at
 * SIGNAL_WINDOW_HOURS; the extra days exist so "why did the counter say 12 on
 * Tuesday?" is answerable, not because anything reads them.
 */
export const SIGNAL_RETENTION_DAYS = 7;

/** What an emit site supplies. */
export interface SignalInput {
  /** The row this is about. Idempotency key together with `section`. */
  entityId: string | number | bigint;
  /** Human-readable, for incident reading. Never rendered in the badge. */
  label?: string | null;
  origin: SignalOrigin;
  /** The non-staff actor, when there was one. */
  actorId?: bigint | null;
  /** The merchant this concerns, when it concerns one. */
  ownerId?: bigint | null;
  /** >1 when ONE row stands in for a batch. */
  itemCount?: number;
}

/** One counter, as the API returns it. */
export interface SectionBadge {
  section: SignalSection;
  /** Capped at SIGNAL_CAP + 1 — the client renders "99+" at the ceiling. */
  count: number;
  /** True at the ceiling, so the client never has to know the cap's value. */
  capped: boolean;
}
