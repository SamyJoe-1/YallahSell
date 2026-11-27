/**
 * The notification vocabulary — the ONE list of what fires and who it reaches.
 *
 * Every entry here is a decision about ACCESS, not about copy. The panel's
 * rendering, the settings gear's toggle list, the SSE push filter and the feed
 * query all read this table, so a type that is not in it cannot be emitted, and
 * a type in it cannot leak to somebody the descriptor does not name.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY AN AUDIENCE IS A DESCRIPTOR AND NOT A LIST OF USERS
 * ─────────────────────────────────────────────────────────────────────────────
 * See 026_notifications.sql. Short version: a written-down audience is a
 * snapshot of an access rule, and access rules move. The descriptor is
 * evaluated against the viewer's live permission set (already a Redis GET via
 * AuthzService) every time the feed is read, so an agent assigned to an order
 * tomorrow can see today's events on it, and an agent unassigned stops seeing
 * them — with no backfill and no cleanup job.
 */

/** Sections. The `type` prefix is the section; the panel tabs off this. */
export type NotificationSection =
  | 'order'
  | 'product'
  | 'sku'
  | 'user'
  | 'banner'
  | 'collection'
  | 'security'
  | 'invoice'
  | 'system';

/**
 * Every notification type in the platform.
 *
 * A closed union rather than `${string}.${string}`: unlike ActivityAction —
 * where a missing verb costs an audit line — a typo'd notification type is a
 * message with NO audience descriptor, which either reaches nobody or reaches
 * everybody. Both are silent failures, so this one is worth the compile error.
 */
export type NotificationType =
  // ── Products (staff only; merchants cannot create products at all) ─────────
  | 'product.created'
  // ── Stock. Band TRANSITIONS, never stock levels. See StockBandService. ─────
  | 'sku.stock_low' //      entered 16–30
  | 'sku.stock_critical' // entered 1–15
  | 'sku.stock_out' //      hit 0
  // ── Users. Admin-exclusive by construction — see AUDIENCE below. ──────────
  | 'user.registered' //    self-service sign-up
  | 'user.created' //       created by an admin from the dashboard
  | 'user.disabled' //      an admin flipped the account kill-switch off
  | 'user.enabled' //       …and back on
  // ── Content ───────────────────────────────────────────────────────────────
  | 'banner.created'
  | 'collection.created'
  // ── Orders ────────────────────────────────────────────────────────────────
  | 'order.created' //          ONE integration order
  | 'order.imported' //         a bulk import — ONE row carrying a count
  | 'order.confirmed'
  | 'order.delivered'
  // ── Security. Addressed to ONE account owner and nobody else. ─────────────
  | 'security.new_device'
  // A staff member redeemed an Access Link and is now signed in AS this user.
  | 'security.access_link'
  // ── Invoices (046). A services merchant owes the platform; these track the
  //    payment of that debt. `request_submitted` is staff-facing (who settles
  //    invoices); the other three are addressed to the one merchant. ─────────
  | 'invoice.request_submitted'
  | 'invoice.request_approved'
  | 'invoice.request_rejected'
  | 'invoice.payment_recorded'
  // ── Wallets (052). The mirror of the four above, for the withdrawal side —
  //    we owe the merchant and he draws it — plus the fleet-wide Reset. ──────
  | 'invoice.withdrawal_submitted'
  | 'invoice.withdrawal_approved'
  | 'invoice.withdrawal_rejected'
  | 'invoice.wallet_reset'
  // ── Agency subscriptions (131). `submitted` is staff-facing; the rest are
  //    addressed to the one agency. ────────────────────────────────────────
  | 'invoice.subscription_submitted'
  | 'invoice.subscription_approved'
  | 'invoice.subscription_rejected'
  | 'invoice.subscription_due'
  | 'invoice.subscription_expired'
  // ── System broadcast (the future manual push to all merchants) ────────────
  | 'system.announcement';

/**
 * How an event finds its readers.
 *
 *   permission     ARM 1. Everybody holding this key. Unbounded audience,
 *                  stored as one VARCHAR. NULL for events that are purely
 *                  addressed (an order update that concerns two named people
 *                  and nobody else).
 *
 *   ownerScoped    Narrows arm 1 to the owner named on the event. `true` means
 *                  "…and only for your own rows". It exists for exactly one
 *                  case today — a wholesale merchant's low stock, where the
 *                  permission arm would otherwise deliver one alert per
 *                  merchant per SKU to every platform stock manager.
 *
 *   addressed      ARM 2 is in play: the emit site names specific user ids
 *                  (`targets`). Bounded and small — an order names its merchant
 *                  and its agent, two rows.
 *
 * `permission: null` + `addressed: false` would be an event nobody can ever
 * read; the service rejects it rather than writing a row into the void.
 */
export interface AudienceSpec {
  readonly permission: string | null;
  readonly ownerScoped?: boolean;
  readonly addressed?: boolean;
}

/**
 * THE ACCESS TABLE.
 *
 * Read this as the answer to "who sees what", because it is the only place that
 * answers it. Every permission key below exists in prisma/permissions.mjs — a
 * descriptor naming a key nobody can hold is a notification nobody receives,
 * and that failure is invisible (see the `users.viewPii` note in that file for
 * what an unseeded permission costs).
 */
export const AUDIENCE: Record<NotificationType, AudienceSpec> = {
  // `products.manage`, NOT `products.view`.
  //
  // This was `products.view` and it was WRONG, caught by checking the seeded
  // grants rather than the name: the `merchant` role holds `products.view`,
  // because that is the key that lets a merchant BROWSE the marketplace
  // catalog. Keying the staff notification on it would have delivered "a new
  // product was created" to every merchant on the platform — the exact leak
  // that must not happen, arrived at by picking the permission whose name
  // sounded closest.
  //
  // `products.manage` is the create/edit grant and is staff-only. The people
  // who are told a product was created are the people who could have created
  // it. When a permission is used as an AUDIENCE, the question is never "what
  // does this key sound like" — it is "who actually holds it".
  'product.created': { permission: 'products.manage' },

  // Stock is TWO audiences wearing one type, and it needs BOTH arms:
  //
  //   platform SKU (merchant_key = 0)
  //       audienceOwnerId = 0, no targets. Every holder of `products.stock`
  //       gets it. Our stock, our problem.
  //
  //   wholesale SKU (merchant_key = the owner)
  //       audienceOwnerId = that merchant, AND he is named in `targets`.
  //
  // The `targets` half is load-bearing and was missing at first. `ownerScoped`
  // alone narrows the PERMISSION arm to the owner's rows — but the owner is a
  // merchant, and no merchant role holds `products.stock` (it is the grant that
  // lets you EDIT stock, which a merchant must not have over ours). So the
  // permission arm excluded the staff correctly and then excluded the merchant
  // too, and the alert reached NOBODY.
  //
  // Naming him is also the more honest description of the fact: he is one
  // specific person, which is what the addressed arm is for. `ownerScoped` then
  // does the remaining job of keeping the platform's stock managers out of a
  // merchant's private inventory problem.
  'sku.stock_low': {
    permission: 'products.stock',
    ownerScoped: true,
    addressed: true,
  },
  'sku.stock_critical': {
    permission: 'products.stock',
    ownerScoped: true,
    addressed: true,
  },
  'sku.stock_out': {
    permission: 'products.stock',
    ownerScoped: true,
    addressed: true,
  },

  // Admin-exclusive, and exclusive by CONSTRUCTION rather than by a check
  // somewhere: `users.view` is a staff grant, no merchant role holds it, and
  // the feed query cannot return a row whose only arm is a key the viewer does
  // not have. There is no code path that could leak these.
  'user.registered': { permission: 'users.view' },
  'user.created': { permission: 'users.view' },
  'user.disabled': { permission: 'users.view' },
  'user.enabled': { permission: 'users.view' },

  'banner.created': { permission: 'banners.view' },
  'collection.created': { permission: 'collections.view' },

  // ── Orders: BOTH arms, and this is the case the whole design exists for ────
  //
  // `orders.viewAll` is the staff arm — supervisors and anyone who may see
  // everybody's orders. `addressed` is the other: the emit site names the
  // order's merchant and its assigned agent.
  //
  // The result is exactly the rule already enforced in orders.service.ts:211 —
  // an agent sees an order iff it is assigned to them, a merchant sees their
  // own, and staff with viewAll see everything — reproduced here for free, from
  // the same permission set, with no second copy of the predicate to drift.
  'order.created': { permission: 'orders.viewAll', addressed: true },
  'order.imported': { permission: 'orders.viewAll', addressed: true },
  'order.confirmed': { permission: 'orders.viewAll', addressed: true },
  'order.delivered': { permission: 'orders.viewAll', addressed: true },

  // The ONLY purely-addressed type: no permission arm at all. A sign-in alert
  // concerns exactly one person — the account holder — and there is no
  // supervisor grant that should widen it. `permission: null` makes that
  // structural: there is no key anybody could hold that would return this row.
  'security.new_device': { permission: null, addressed: true },

  // Same shape as new_device and for the same reason: a "someone accessed your
  // account" alert concerns exactly the account owner. No permission arm — no
  // key anybody could hold widens it.
  'security.access_link': { permission: null, addressed: true },

  // Invoices (046). The staff arm is whoever settles invoices; the other three
  // are purely addressed to the merchant whose debt it is — no permission arm,
  // like `security.new_device`, because no supervisor grant should widen "your
  // payment was approved".
  'invoice.request_submitted': { permission: 'wallet.invoices.settle' },
  'invoice.request_approved': { permission: null, addressed: true },
  'invoice.request_rejected': { permission: null, addressed: true },
  'invoice.payment_recorded': { permission: null, addressed: true },

  // Wallets (052). `withdrawal_submitted` is the staff arm — same key as
  // `request_submitted`, so every staffer who can open the Wallets page is
  // told a cash-out is waiting. The other three are addressed to the one
  // merchant, like their invoice-side twins. `wallet_reset` is the platform
  // telling a merchant his balance was zeroed — his event, nobody else's.
  'invoice.withdrawal_submitted': { permission: 'wallet.invoices.settle' },
  'invoice.withdrawal_approved': { permission: null, addressed: true },
  'invoice.withdrawal_rejected': { permission: null, addressed: true },
  'invoice.wallet_reset': { permission: null, addressed: true },
  'invoice.subscription_submitted': { permission: 'subscriptions.manage' },
  'invoice.subscription_approved': { permission: null, addressed: true },
  'invoice.subscription_rejected': { permission: null, addressed: true },
  'invoice.subscription_due': { permission: null, addressed: true },
  'invoice.subscription_expired': { permission: null, addressed: true },

  // A broadcast to everybody who can open the dashboard at all. `dashboard.view`
  // is the closest thing to "is a user of this platform" that is already a
  // seeded permission, which keeps this from needing a special case in the
  // query — a broadcast is an ordinary permission-arm event with a very common
  // key, not a fourth kind of audience.
  'system.announcement': { permission: 'dashboard.view' },
};

/** The section a type belongs to. Derived from the prefix — one source. */
export function sectionOf(type: NotificationType): NotificationSection {
  return type.slice(0, type.indexOf('.')) as NotificationSection;
}

/** Every type, for the settings gear to filter down to the viewer's own. */
export const ALL_TYPES = Object.keys(AUDIENCE) as NotificationType[];

/**
 * What the emit site supplies. Identity, time and the event id are the
 * service's job — a caller that had to generate a uuid would eventually
 * generate a duplicate one.
 */
export interface NotificationInput {
  type: NotificationType;
  entityType: string;
  entityId?: string | number | bigint | null;
  title: string;
  body?: string | null;
  /** Deep-link parameters and the handful of numbers the row renders. */
  data?: Record<string, unknown> | null;
  /**
   * ARM 2. The named recipients. Duplicates and nulls are stripped by the
   * service, and the actor is removed — nobody needs to be told what they just
   * did themselves.
   */
  targets?: (bigint | null | undefined)[];
  /** Narrows the permission arm to one owner's rows. See AudienceSpec. */
  audienceOwnerId?: bigint | null;
  /** Set on a bulk operation; ONE row stands in for the whole batch. */
  batchId?: string | null;
  itemCount?: number;
  actorId?: bigint | null;
  actorLabel?: string | null;
}

/**
 * A row that has been written and is waiting to be announced.
 *
 * The two halves of the emit are deliberately separate calls: the ROW is
 * written inside the business transaction (so a rolled-back order cannot leave
 * a notification claiming it was confirmed), and the KAFKA PUBLISH happens
 * after commit (so nothing is announced that might still be rolled back). This
 * is the object that travels between the two.
 */
export interface StagedNotification {
  id: string;
  eventId: string;
  type: NotificationType;
  audienceKey: string | null;
  audienceOwnerId: string | null;
  targets: string[];
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  entityType: string;
  entityId: string | null;
  itemCount: number;
  actorId: string | null;
  actorLabel: string | null;
  createdAt: string;
}

/** The Kafka topic. Its own, NOT `activity.v1` — see the migration's header. */
export const NOTIFICATIONS_TOPIC = 'notifications.v1';

/**
 * How long a notification stays in the feed.
 *
 * 14 days (owner's call). The feed is a "what happened lately" surface, not the
 * audit trail — `activity_log` is the permanent record and is partitioned for
 * it. Anything older than two weeks is scrollback nobody reads, and keeping it
 * only grows a table the two-arm feed query hits on every bell open. Enforced
 * by `NotificationsService.sweep()`, run on the retention timer.
 */
export const RETENTION_DAYS = 14;
