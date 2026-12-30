/**
 * The single event shape every dashboard section emits.
 *
 * ONE vocabulary, ONE table. Countries, Products, SKUs, Users, Roles, Archive
 * and whatever is added next all produce this record — they are told apart by
 * `entityType` and `action`, never by having a table of their own.
 */

/**
 * `section.verb`, past tense. The prefix IS the section, so `LIKE 'product.%'`
 * filters a whole area without a second column that could drift out of sync
 * with this one.
 *
 * Kept as a plain string union rather than a DB enum: adding an action must be
 * a one-line code change, not a migration. The column is VARCHAR(60) for the
 * same reason.
 */
export type ActivityAction =
  // Generic lifecycle — every section uses these four.
  | `${string}.created`
  | `${string}.updated`
  | `${string}.archived`
  | `${string}.restored`
  // The irreversible one. Distinct from `.archived` on purpose: after a purge
  // this activity row and the deletion batch are the ONLY surviving evidence
  // that the data existed, so it must not be filed under the same verb as the
  // reversible act.
  | `${string}.purged`
  // Specific verbs where "updated" would lose the thing worth auditing.
  | 'product.status_changed'
  // The `availability` toggle — show / hide on the storefront listings. Its own
  // verb, not `product.updated`: it is a merchandising decision (in the aisles
  // or not) that people ask the audit trail about independently of any content
  // edit, exactly like `.status_changed` next to it.
  | 'product.availability_changed'
  // The two writes behind the Pricing dialog (035). Not `product.updated`: what
  // an up-sell costs and what a product is offered beside are the two questions
  // asked of this audit trail when an order's money looks wrong, and burying
  // them under the same verb as a description tweak means scrolling past fifty
  // content edits to find the one price change that explains it.
  | 'product.pricing_changed'
  | 'product.cross_sell_changed'
  // Filed under `sku.` and not `product.` on purpose: stock is the one thing on
  // a product that moves without anybody editing the product, and folding it
  // into `product.updated` would bury every warehouse movement in a feed of
  // description tweaks. The dedicated stock page reads `LIKE 'sku.%'`.
  | 'sku.stock_changed'
  // The row moved to another code (its physical SKU changed) — the stock page's SKU edit.
  | 'sku.code_changed'
  // 073: a PHYSICAL total (sku_list) set by a person or a QS sync, apart from
  // any owner row. Deliberately NOT `sku.` — the row ledgers read `sku.%`.
  | 'sku_list.stock_changed'
  // An integration's lifecycle is not "updated". Verifying one claims a store
  // domain platform-wide, toggling it starts or stops real orders arriving, and
  // rotating its secret instantly breaks the URL pasted into somebody's Shopify
  // admin. Three different questions get asked of the audit trail afterwards
  // ("when did orders stop?", "who killed the URL?"), and `.updated` answers
  // none of them.
  | 'integration.verified'
  | 'integration.enabled'
  | 'integration.disabled'
  | 'integration.secret_rotated'
  | 'integration.signing_secret_rotated'
  // Orders (016). Four verbs and not `order.updated`, because the order view's
  // activity panel is read to answer four DIFFERENT questions and `.updated`
  // answers none of them: "who confirmed it?", "who unwound it and what came
  // back?", "how many times did we actually ring?", "who added the up-sell?".
  //
  // `order.reset` is the one that matters most. It is the only act that moves
  // stock and money BACKWARDS, and after it the lines may legitimately change —
  // so the audit trail has to distinguish it from an ordinary edit or the
  // before/after of a reset looks like tampering.
  // `order.created` — the row came into existence, and by which of the two
  // doors. Its own verb rather than a `status_changed` to the initial state:
  // "who created this?" is the first question asked of a disputed order, and
  // an import writes ONE `order.imported` event for a whole sheet rather than
  // 2,000 `order.created` ones, which would bury every other verb in the feed
  // and cost 2,000 buffer slots for a single operator action.
  | 'order.created'
  | 'order.imported'
  | 'order.status_changed'
  | 'order.reset'
  | 'order.paid'
  | 'order.resettled'
  | 'order.refunded'
  | 'order.contacted'
  | 'order.items_changed'
  // `order.assigned` — who set or cleared the operator (`agent_id`). Its own
  // verb because the order view reads it to answer "why is this in my queue?"
  // and an agent's "My Orders" is defined entirely by this field.
  | 'order.assigned'
  // Hidden from the Merchants Orders pages (`orders.hidden`).
  | 'order.hidden'
  // `order.dispatch_changed` — the dispatch sub-stage under `wfd` moved
  // (label_created → preparing → ready). Its own verb, not `order.status_changed`:
  // no stock or money moved, and the logistics timeline reads it apart from the
  // real status edges.
  | 'order.dispatch_changed'
  // `order.awb_changed` — staff corrected the carrier AWB while the order was in DIP.
  | 'order.awb_changed'
  // Two more from 018, and both are their own verb for the same reason as the
  // four above — each answers a question `.updated` cannot:
  //
  //   client_updated       "who changed the address, and to what?" This is the
  //                        one support reads when a parcel goes to the wrong
  //                        street, and it carries a field-level diff.
  //   final_total_changed  "who moved what the customer pays?" It is the only
  //                        number an operator can change AFTER confirmation,
  //                        and it is what the driver collects at the door.
  | 'order.client_updated'
  | 'order.final_total_changed'
  | 'order.final_total_requested'
  | 'order.final_total_rejected'
  // Wallet (031). The accountant's approve / hold / reject on a settled
  // transaction. Its own verb because the wallet page's history reads it to
  // answer "who withheld this payout, and when?" — and because it moves a
  // balance card without any order changing.
  | 'wallet.txn_status_changed'
  // Hard-delete of one transaction off the admin Transactions feed (or the
  // 30-day sweep). Its own verb because it removes a row WITHOUT moving a
  // balance — "who deleted this, and when?" with no matching rollup change.
  | 'wallet.txn_deleted'
  | 'wallet.txn_corrected'
  // 141: staff added money to a wallet, or took it off, by hand.
  | 'wallet.manual_txn'
  // 143: staff set, changed or removed a hold on a merchant's balance.
  | 'wallet.hold_changed'
  | 'trader_wallet.manual_txn'
  // Trader wallet (140): staff decisions on what a trader is owed, the payout
  // itself, and the per-piece due amounts every future credit is built from.
  | 'trader_wallet.txn_status_changed'
  | 'trader_wallet.txn_corrected'
  | 'trader_wallet.withdrawn'
  | 'product.trader_due_changed'
  // Order Purchases (145). The full story of an order is in its own log
  // (purchase_order_log); these put the same acts in the platform-wide feed.
  | 'purchase.order_changed'
  | 'purchase.supplier_changed'
  | 'purchase.price_changed'
  // Invoices (046). A merchant owes the platform; these four are the payment
  // trail. `.requested` and `.recorded` are distinct doors (merchant asks vs
  // admin books it directly); `.approved` / `.rejected` are the admin's
  // decision on a request. `.updated` would answer none of "who paid this?",
  // "who approved it?", "why was mine turned down?".
  | 'invoice_payment.requested'
  | 'invoice_payment.recorded'
  | 'invoice_payment.approved'
  | 'invoice_payment.rejected'
  | 'invoice_payment.edited'
  // Wallets (052). The fleet-wide "Reset all wallets" — one line for the whole
  // batch, carrying the affected count and the batch id. Its own verb because
  // it zeroes every balance at once, which no other event does.
  | 'wallet.reset_all'
  // Same reset, scoped to one merchant from the Wallets row/bulk action —
  // its own verb because the entity id is that merchant, not null.
  | 'wallet.reset_one'
  // Landing pages (041). The review gate's three edges, each its own verb
  // because each answers a different question the trail is read for: "who put
  // this URL on the public web?", "why was mine turned down?", "who pulled a
  // live page while it was running ads?". `.updated` answers none of them, and
  // the last one costs the seller money the moment it happens.
  | 'landing_page.created'
  | 'landing_page.updated'
  | 'landing_page.approved'
  | 'landing_page.rejected'
  | 'landing_page.reopened'
  // A pending edit to an already-LIVE page (see `LandingService.save`). Its
  // own verbs, not `.updated`/`.approved`/`.rejected`: none of those distinguish
  // "the page changed" from "an edit is waiting while the page keeps running
  // exactly as it was" — and that distinction is the whole point of the trail
  // entry.
  | 'landing_page.draft_submitted'
  | 'landing_page.draft_approved'
  | 'landing_page.draft_rejected'
  // 083 — abandoned checkout turned into an order, and the merchant store.
  | 'landing_lead.converted'
  | 'store.updated'
  | 'store.enabled'
  | 'store.disabled'
  | 'store.deleted'
  | 'store.trusted'
  | 'store.untrusted'
  | 'store.domain.connected'
  | 'store.domain.removed'
  // 103 — store safety
  | 'store.phone.blocked'
  | 'store.phone.unblocked'
  | 'store.report.closed'
  | 'user.roles_changed'
  // The account kill-switch (`users.active`). Its own verb, not `user.updated`:
  // "who locked this person out, and when?" is the question the audit trail is
  // read to answer after someone loses access, and folding it into a generic
  // edit would bury it under profile tweaks. Same reasoning as
  // `integration.enabled` / `integration.disabled` above.
  | 'user.disabled'
  | 'user.enabled'
  // Access Link (impersonation). Two verbs, because "an operator minted a
  // login-as link" and "someone actually used one to sign in AS this account"
  // are separate facts the audit trail is read to reconstruct after the event.
  | 'user.access_link_minted'
  | 'user.access_link_used'
  | 'user.password_changed'
  // Bulk "Assign / Unassign account manager" from the Users list. Its own verb
  // for the same reason as the kill-switch above: "who put this merchant under
  // which manager, and when?" is a distinct audit question.
  | 'user.account_manager_assigned'
  | 'user.account_manager_cleared'
  | 'affiliate.code_set'
  | 'affiliate.rates_set'
  | 'agency.enabled'
  | 'agency.disabled'
  | 'agency.settings_saved'
  | 'agency.attached'
  | 'agency.detached'
  | 'agency.subscription_created'
  | 'agency.subscription_updated'
  | 'agency.subscription_closed'
  | 'agency.subscription_approved'
  | 'agency.subscription_rejected'
  | 'role.permissions_changed'
  | 'country.rate_changed'
  | 'cache.flushed'
  | 'auth.login'
  | 'auth.login_failed';

/** What the caller supplies. Everything else is filled in by the service. */
export interface ActivityInput {
  action: ActivityAction;
  /** Matches EntityKey in soft-delete/cascade-plan.ts — one vocabulary. */
  entityType: string;
  entityId?: string | number | bigint | null;
  /**
   * Captured NOW, on purpose. The timeline must still read correctly after the
   * entity is archived or renamed; resolving the label at read time would make
   * history change retroactively.
   */
  entityLabel?: string | null;
  /** Pre-rendered sentence for the feed. The UI never builds one from `diff`. */
  summary?: string | null;
  /** Changed fields only: `{ field: [before, after] }`. Truncated on the way out. */
  diff?: Record<string, [unknown, unknown]> | null;
  /** Override the ambient actor — used by CLI and consumers acting as nobody. */
  actorId?: bigint | null;
  actorLabel?: string | null;
}

/** The wire/storage record: an ActivityInput with identity and time attached. */
export interface ActivityEvent {
  eventId: string;
  occurredAt: Date;
  actorId: bigint | null;
  actorLabel: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string | null;
  summary: string | null;
  diffJson: string | null;
  ip: string | null;
  requestId: string | null;
}

/**
 * Where a batch of events ends up.
 *
 * Two implementations, one interface, chosen by config: `direct` writes to
 * MySQL in the API process, `kafka` publishes and lets a consumer do the write.
 * Callers of ActivityService never know which is active, which is the point —
 * provisioning a broker later must not touch a single emit site.
 */
export interface ActivitySink {
  readonly name: string;
  /** Deliver a batch. Throwing signals failure; the buffer decides what next. */
  deliver(batch: ActivityEvent[]): Promise<void>;
  /** Best-effort readiness. False routes the buffer to its fallback. */
  healthy(): boolean;
  close?(): Promise<void>;
}

/**
 * Longest `diff_json` a single event may carry.
 *
 * An audit row is a statement about what changed, not a copy of the record. A
 * product with a 200KB description would otherwise push 400KB into a batch
 * insert on every edit — that is how one careless field turns the audit trail
 * into the reason the VPS runs out of disk.
 */
export const MAX_DIFF_BYTES = 4_000;

export function truncateDiff(
  diff: Record<string, [unknown, unknown]> | null | undefined,
): string | null {
  if (!diff || Object.keys(diff).length === 0) return null;
  const json = JSON.stringify(diff);
  if (json.length <= MAX_DIFF_BYTES) return json;
  // Keep it valid JSON rather than a sliced string — a consumer that parses
  // this must never be handed a fragment.
  return JSON.stringify({
    _truncated: true,
    _originalBytes: json.length,
    fields: Object.keys(diff),
  });
}

/**
 * Entity types whose per-entity timeline is read from cache. The sink drops the
 * feed key of every such entity the moment a row for it LANDS in MySQL — not
 * when it is recorded: the buffer/Kafka path delivers later than `record()`, so
 * invalidating at record time would let a reader re-cache the pre-write feed.
 */
export const CACHED_FEED_ENTITY_TYPES: ReadonlySet<string> = new Set(['order']);

/** One entity's timeline document. Shared by the reader and the sink's DEL. */
export const entityFeedKey = (entityType: string, entityId: string | bigint): string =>
  `act:feed:${entityType}:${entityId}`;
