/**
 * The platform's permission vocabulary — the ONE list.
 *
 * Extracted from seed.mjs so that `scripts/sync-permissions.mjs` can add new
 * keys to a live database without running the full seed (which also rewrites
 * demo-user password hashes). Two copies of this list is how a permission ends
 * up enforced in code but absent from the database — see the note on
 * `users.viewPii` for what that costs.
 *
 * Each entry is `[key, group]`. `group` is the section heading the Permissions
 * screen files it under.
 */

export const PERMISSIONS = [
  ['dashboard.view', 'dashboard'],
  ['orders.view', 'orders'], ['orders.manage', 'orders'],
  // Orders (016). `orders.manage` is kept for the sections that still ride it,
  // but the order screens use the split below, because "manage an order" covers
  // six acts with wildly different blast radii.
  //
  //   viewAll            see EVERYBODY'S orders, not just my own. Staff only.
  //                      Same shape as integrations.viewAll and for the same
  //                      reason: one key meaning "mine" for a merchant and
  //                      "everyone's" for staff is how a support agent ends up
  //                      reading somebody's customer list.
  ['orders.viewAll', 'orders'],
  //   (nav) merchantsOrders  SIDEBAR VISIBILITY ONLY — shows the "Merchants
  //                      Orders" row. Authorises nothing: never checked by the API.
  ['nav.merchantsOrders', 'orders'],
  //   status.advance    move an order forward. The ordinary call-center grant.
  ['orders.status.advance', 'orders'],
  // Correct an order's carrier AWB (QS) while it is in DIP. Staff only — it is in
  // no seller set; admin tiers receive it through their "everything minus" sets.
  ['orders.awbEdit', 'orders'],
  //   status.cancel      kill it. Terminal AND billable — a call-center profile
  //                      charges for a cancellation — and it is where fraud
  //                      hides, so it is not the same grant as advancing.
  ['orders.status.cancel', 'orders'],
  //   status.back        "Back to Pending", the call-center mis-click fix.
  //                      Never a way out of logistics; that is Reset's job.
  ['orders.status.back', 'orders'],
  //   dispatch.advance   move a logistic order's dispatch sub-stage
  //                      (label_created -> preparing -> ready) while it sits in
  //                      `wfd`. Its own key, NOT folded into status.advance: it
  //                      is a warehouse act with no money or stock consequence,
  //                      and the people who do it are not the people who
  //                      confirm orders.
  ['orders.dispatch.advance', 'orders'],
  //   reset              THE DANGEROUS ONE. Moves stock and money BACKWARDS and
  //                      re-opens the items editor. Deliberately not folded into
  //                      anything else: everyone who may edit an order should
  //                      NOT thereby be able to unwind a settled one.
  ['orders.reset', 'orders'],
  //   markPaid           "Set as paid" (bulk only): confirms the COD cash arrived and
  //                      releases a delivered order's profit − fees into the wallet.
  //                      Moves money FORWARD, so its own key, not folded into reset.
  ['orders.markPaid', 'orders'],
  //   refund             "Refund" (bulk only): takes a delivered, PAID order back — a negative
  //                      wallet transaction mirrors the payout, the order becomes `returned`
  //                      and its stock returns. Reverses money, so its own key (094).
  ['orders.refund', 'orders'],
  //   failedShipping.view  the "Failed Shipping" page and the red ! mark: carrier /
  //                        stock refusal reasons are for admins, not merchants.
  ['orders.failedShipping.view', 'orders'],
  //   items.edit         change the product lines (only while pending/processing).
  ['orders.items.edit', 'orders'],
  //   primaryTotal.edit  change the marketer's declared order total. Split from
  //                      items.edit because it moves his profit directly without
  //                      touching a single line.
  ['orders.primaryTotal.edit', 'orders'],
  //   sellPrice.edit     change an UP-SELL / CROSS-SELL line's unit price while
  //                      adding or editing it (floored like always). LOW risk —
  //                      unlike primaryTotal.edit — so it can be given to agents.
  ['orders.sellPrice.edit', 'orders'],
  //   client.edit        change the customer's name, phone and address. Split
  //                      from items.edit because they are different jobs: a
  //                      pricing operator works the basket, a call-center agent
  //                      works the address, and neither needs the other's reach.
  ['orders.client.edit', 'orders'],
  //   finalTotal.edit    what the customer pays at the door. Its own grant
  //                      because it is the one number an operator can move
  //                      AFTER confirmation, and it is what the driver collects.
  ['orders.finalTotal.edit', 'orders'],
  //   finalTotal.request file a final-price change for a supervisor to approve or
  //                      reject ("Send to Review"). For roles WITHOUT finalTotal.edit.
  ['orders.finalTotal.request', 'orders'],
  //
  // ── Finance visibility. THREE grants, not one. ────────────────────────────
  // The finance panel shows three different people's money, and "can see the
  // finance card" is not a real permission — it is how a call-center agent ends
  // up reading a merchant's margin. Each line is gated by whose money it is:
  //
  //   finance.viewFees      the operation's own costs: delivery fee, accruals.
  //                         The widest of the three; a logistics lead needs it.
  ['orders.finance.viewFees', 'orders'],
  //   finance.viewMarketer  the MARKETER's payout lines. His business, and the
  //                         number that reveals his sourcing margin.
  ['orders.finance.viewMarketer', 'orders'],
  //   finance.viewCompany   the company's cut of the lift. Management only.
  ['orders.finance.viewCompany', 'orders'],
  //
  // ── Intake (029). TWO grants, and deliberately not one. ───────────────────
  //   create   type ONE order into the form. The ordinary grant — this is what
  //            a call-center agent does with a phone lead, and its blast radius
  //            is one row they are looking at.
  ['orders.create', 'orders'],
  //   import   push a FILE of two thousand at once, for any merchant. A
  //            supervisory act with a supervisory blast radius: one mis-picked
  //            merchant on the wizard's confirm step writes 2,000 rows against
  //            the wrong account, and no amount of care on the form prevents
  //            it. Folding this into `create` would hand every agent that
  //            gesture on the day they are hired.
  ['orders.import', 'orders'],
  // Clients (123). `clients.view` = EVERY client, all merchants' numbers, Hidden
  // and Fresh Leads (staff). `clients.viewOwn` = the SAME pages force-scoped to
  // clients who ordered from the caller, with only his own orders' numbers (a
  // merchant). Two keys for the same reason as reports.view / reports.viewOwn: one
  // key meaning "mine" for one role and "everyone's" for another is how a support
  // agent ends up reading somebody's customer list.
  //   clients.hide    Hide / Unhide (the Hidden page).
  //   clients.create  Create client + Import clients.
  ['clients.view', 'clients'],
  ['clients.viewOwn', 'clients'],
  ['clients.hide', 'clients'],
  ['clients.create', 'clients'],
  //   clients.delete  Delete a client with no live order (Fresh Leads). Destructive, so its own key.
  ['clients.delete', 'clients'],
  //   clients.viewGroups  an AGENT's view: only the clients of the groups assigned to him
  //                       (Clients ▸ Groups ▸ Assign agents). View + Create order, nothing else.
  //   clients.groups      Set / Remove group in bulk, and the Groups page (create, rename,
  //                       delete, assign agents). Staff.
  //   clients.export      export the Clients table (scoped exactly like the screen).
  ['clients.viewGroups', 'clients'],
  ['clients.groups', 'clients'],
  ['clients.export', 'clients'],
  //   delete   archive an order (single or bulk) into the Archive section,
  //            restorable as one batch. A supervisory act, separate from every
  //            status grant: cancelling an order and hiding it from the queue
  //            are different decisions. Refused outright once the order's
  //            finance is settled — see the `order` cascade plan.
  ['orders.delete', 'orders'],
  //   export   pull the queue the caller can currently see to xlsx, under the
  //            active filters and sidebar view. Its own grant, NOT `exports.
  //            create` (which guards the admin lists and no merchant holds):
  //            a merchant exporting his own orders is routine self-service,
  //            scoped by the same `scopeFor` predicate as the screen, so the
  //            sheet can never carry a row the screen would not show.
  ['orders.export', 'orders'],
  ['products.view', 'products'], ['products.manage', 'products'],
  ['leads.view', 'leads'], ['leads.manage', 'leads'],
  ['wallet.view', 'wallet'], ['wallet.manage', 'wallet'],
  // Export the wallet transaction sheet. Self-service like `orders.export`:
  // the sheet rides the same scope as the grid (a merchant gets only his own
  // wallet), so it is NOT `exports.create` (which guards the admin lists and
  // which no merchant holds). Run `node scripts/sync-roles.mjs` after deploy.
  ['wallet.export', 'wallet'],
  // Wallet (031). `wallet.view` is the self-service grant — my three cards, my
  // transactions. The two below split what `.manage` was too coarse for:
  //   viewAll  see ANYONE'S wallet. Staff / accounting. The only grant that
  //            widens scope past self — same shape as orders.viewAll.
  //   review   approve / hold / reject a settled transaction. Reading a
  //            balance and withholding a payout are different trust levels.
  //            Also gates the admin Transactions feed's bulk approve/reject/
  //            pending. DELETE on that feed rides `wallet.viewAll` — anyone
  //            who can see every wallet can prune a row (it moves no balance).
  ['wallet.viewAll', 'wallet'],
  // Yallahsell Wallet: all merchants' transactions, fees as our profit. Read-only.
  ['wallet.company.view', 'wallet'],
  ['wallet.review', 'wallet'],
  // Invoices & Bank Accounts (046). A services-only merchant runs a NEGATIVE
  // Withdrawn Balance — money he owes the platform. These three gate the admin
  // side of collecting it; the merchant side (his own invoice, his own request,
  // his own bank accounts) rides `wallet.view` + an ownership check.
  //   invoices.view     the Finance → Invoices table (every merchant in debt)
  //                     and all payment history. Read-only.
  //   invoices.settle   record a payment, or approve / reject a merchant's
  //                     request — the acts that move `wallet_rollup`. Split
  //                     from `.view` for the same reason `wallet.review` is
  //                     split from `wallet.viewAll`: reading a debt and paying
  //                     it down are different trust.
  //   bankAccounts.manage   CRUD on ANY merchant's bank accounts (add from the
  //                     Bank Accounts page's "Add account", edit, delete, set
  //                     primary). Enforced but not seeded = an outage wearing a
  //                     security control's clothes; run
  //                     `node scripts/sync-permissions.mjs` after deploy.
  ['wallet.invoices.view', 'wallet'],
  ['wallet.invoices.settle', 'wallet'],
  ['wallet.bankAccounts.manage', 'wallet'],
  // 052 — the "Reset all wallets" button on the Wallets page. Zeroes
  // `withdrawn_base` AND `pending_base` for EVERY merchant, in either
  // direction, and cannot be undone. Its own grant, NOT folded into
  // `.settle`: settling one merchant's balance and wiping the whole
  // platform's are different blast radii. Flows to admin / super-admin /
  // developer; removed from `moderation` (which may read the table, not
  // move money — see roles.mjs MODERATION_LOCKED_KEYS). Run
  // `node scripts/sync-permissions.mjs` after deploy or nobody holds it.
  ['wallet.reset', 'wallet'],
  // The Agents page (a supervisor-facing slice of the call-center team —
  // Supervisor / Agent / Super Agent — with NO access to the Users section).
  // Four grants so "see the team" never implies "reset their passwords", and
  // none of them implies `users.*`. The service re-checks per target that the
  // account really is a team member; see authz/agent-team.ts. Run
  // `node scripts/sync-permissions.mjs` after deploy or nobody holds them.
  ['agents.view', 'agents'],
  ['agents.create', 'agents'],
  ['agents.edit', 'agents'],
  ['agents.setStatus', 'agents'],
  // Open ONE team member's analytics (Insights + Agent performance scoped to
  // that agent). Separate so it can be granted to a role that cannot edit.
  ['agents.viewReports', 'agents'],
  ['users.view', 'users'], ['users.manage', 'users'],
  // Reading other people's email address and phone number. Checked in six
  // places (AdminUsersService, ProfileService) and, until now, NEVER SEEDED —
  // so the row did not exist, nobody could hold it, and every contact column in
  // the dashboard rendered blank for everyone including super-admin. A
  // permission that is enforced but not seeded is not a security control, it is
  // an outage: the check works perfectly and the answer is always no.
  ['users.viewPii', 'users'],
  // The account kill-switch (`adminSetUserActive`). SEPARATE from `users.manage`
  // on purpose: disabling an account signs the person out everywhere and blocks
  // their next login, which is routinely a support/ops action delegated without
  // also handing over the full user-edit form. Enforced but not seeded = an
  // outage wearing a security control's clothes — see the `users.viewPii` note
  // above; run `node scripts/sync-permissions.mjs` after deploy.
  ['users.setStatus', 'users'],
  // "Access Link" — mint a 5-minute, single-use URL from the Users list that
  // logs the holder straight into that account (no password, no 2FA, no
  // new-device gate). It is impersonation, so it is the NARROWEST grant in the
  // vocabulary: seeded onto `developer` and `super-admin` ONLY, never `admin`
  // (see roles.mjs `TOP_TIER_ONLY`). Refuses a disabled/banned/suspended
  // target, refuses self, refuses a target whose role outranks or equals the
  // actor's. Every mint and every redemption is written to `access_links` +
  // AuthActivity, and the target is notified by bell + email on redemption.
  ['users.accessLink', 'users'],
  // The Users list's bulk "Assign / Unassign account manager" action
  // (`adminAssignAccountManager`). Not locked anywhere below, so it flows to
  // developer / super-admin / admin / moderation — "moderation or above".
  // Holding this grant ALSO makes a user eligible to be picked as an account
  // manager. Enforced but not seeded until you run
  // `node scripts/sync-permissions.mjs` — see the `users.setStatus` note above.
  ['users.assignManager', 'users'],
  // Affiliate (099): generate a user's referral link and set the per-country
  // commission he earns on delivered orders of merchants who signed up through
  // it. Staff only. Seed with `node scripts/sync-permissions.mjs`.
  ['affiliate.manage', 'affiliate'],
  ['roles.view', 'roles'], ['roles.manage', 'roles'],
  ['permissions.view', 'permissions'], ['permissions.manage', 'permissions'],
  ['countries.view', 'countries'], ['countries.create', 'countries'], ['countries.edit', 'countries'], ['countries.delete', 'countries'],
  ['cities.view', 'cities'], ['cities.create', 'cities'], ['cities.edit', 'cities'], ['cities.delete', 'cities'],
  ['areas.view', 'areas'], ['areas.create', 'areas'], ['areas.edit', 'areas'], ['areas.delete', 'areas'],
  ['exchangeRates.manage', 'exchangeRates'],
  ['shippingLanes.manage', 'shippingLanes'],
  ['settings.manage', 'settings'],
  ['profile.manage', 'profile'],
  ['logs.view', 'logs'],
  // Reading logs is diagnostic; deleting them destroys the evidence of an
  // incident. Anyone investigating should be able to look without also being
  // able to erase what they are looking at.
  ['logs.manage', 'logs'],
  // Separate from settings.manage on purpose: flushing a namespace on a busy
  // marketplace is a capacity event, so it is granted to whoever runs data
  // fixes without also handing them the debug/telemetry switches.
  ['cache.flush', 'cache'],
  ['exports.create', 'exports'],
  // ── Reporting (Reports / Insights / Analytics) ─────────────────────────────
  // ONE key for all three pages, not three. They are three views of the same
  // aggregate — revenue, funnel, acquisition — and every real answer to "who
  // may see the numbers" has been "the whole staff or none of it". Three keys
  // would only create a role that can read revenue but not the conversion rate
  // that produced it, which nobody has ever asked for.
  //
  // Aggregates, not rows: this grant never widens what an individual order or
  // customer record shows.
  //
  //   reports.view     the PLATFORM totals — every merchant, every market. Staff.
  //   reports.viewOwn  the SAME pages, force-scoped to the caller's own
  //                    merchant_id. This is the `viewAll` split after all: a
  //                    merchant now gets Reports, but only his own numbers, and
  //                    the "Merchant" filter is gone for him because there is
  //                    only ever one answer. The resolver picks the scope from
  //                    whichever key the caller holds (`.view` wins).
  //   reports.viewOwnAgent  the SAME pages, force-scoped to the caller's own
  //                    agent_id (o.agent_id = me). For the Agent and Supervisor
  //                    roles: both can have orders assigned directly to them
  //                    (see OPERATOR_ROLE_KEYS in orders.service.ts), so both
  //                    get their own numbers on this grant. The "Merchant" AND
  //                    "Agent" filters are both gone for holders of this key —
  //                    there is only ever one answer (themselves).
  ['reports.view', 'reports'],
  ['reports.viewOwn', 'reports'],
  ['reports.viewOwnAgent', 'reports'],
  // ── Catalog content (dashboard sections) ───────────────────────────────────
  // Split view/manage like every pair above: "can see the category tree" and
  // "can rename a category the whole storefront navigates by" are not the same
  // trust.
  ['categories.view', 'categories'], ['categories.manage', 'categories'],
  ['collections.view', 'collections'], ['collections.manage', 'collections'],
  ['banners.view', 'banners'], ['banners.manage', 'banners'],
  ['service-requests.view', 'service-requests'],
  ['service-requests.manage', 'service-requests'],
  // ── Finance ────────────────────────────────────────────────────────────────
  // Split like every pair above, and the split matters more here than most:
  // reading the price list is what an operator does to answer a client's
  // question; editing it changes what everybody is billed.
  ['profile-fees.view', 'finance'], ['profile-fees.manage', 'finance'],
  // The per-country up-sell / cross-sell margin amounts (037): merchant profit
  // + system fee = the floor, auto uplift = the drop-shipping default. Moved
  // off `country_fees` into their own managed profiles. Same view/manage split
  // and the same reason — the floor decides whether an order's add-on lines
  // pay for the work of shipping them.
  ['margin-profiles.view', 'finance'], ['margin-profiles.manage', 'finance'],
  // ── Archive ────────────────────────────────────────────────────────────────
  // Deliberately NOT folded into the per-section `.manage` grants. Someone who
  // may archive a country is not automatically someone who may un-archive one:
  // restore is the operation that can silently republish retired content to the
  // public storefront, so it is granted on its own.
  // ── The product's four editable areas, one grant each ──────────────────────
  // A product is not one thing that one person owns. `products.manage` used to
  // mean "may change anything about a product", which put the person who fixes
  // a typo in the description and the person who moves 4,000 units of stock on
  // the same grant. Each dedicated page below is therefore its own trust:
  //
  //   products.manage   → the INFORMATION page (title, description, category,
  //                       thumbnail, gallery, slug, keywords) and create.
  //                       Kept under its existing key so no role loses its
  //                       primary product grant in the split.
  //   products.skus     → the MARKETS & SKUS page: which countries this sells
  //                       into, the option matrix, SKU codes, shipping lanes.
  //                       Everything on that page EXCEPT money and stock.
  //   products.pricing  → the money fields on that same page. Split because a
  //                       catalog operator building out a variant matrix and
  //                       whoever is allowed to set the selling price are
  //                       routinely two different people — and the price is the
  //                       field that costs money when it is wrong.
  //   products.stock    → the STOCK page: real units in and out. Deliberately
  //                       NOT part of `products.skus`: creating a SKU row is a
  //                       catalog act, declaring that 4,000 physical units
  //                       exist is a warehouse one.
  //
  // Backfilled below: every role that held `products.manage` before this split
  // receives all four, so the rename changes vocabulary and not one person's
  // access on the day it ships.
  ['products.skus', 'products'],
  ['products.pricing', 'products'],
  ['products.stock', 'products'],
  // Archiving a product takes its offers and SKUs down with it (one cascade
  // batch). Editing a product and retiring one are not the same decision, and
  // until now both rode `products.manage`.
  ['products.delete', 'products'],
  // Products > Bulk actions (price / stock from a sheet). Needed IN ADDITION to
  // the per-action grant (`products.pricing` for prices, `products.stock` for
  // stock): this opens the door, the other decides what may be done inside it.
  ['products.bulk', 'products'],
  // ── QS stock sync + allocation — ADMIN-ONLY, in no seller set ───────────────
  //   stock.sync        scan QS inventory against ours and read the report (and
  //                     the single-row Syncing button). The scan writes NOTHING.
  //   stock.sync-apply  APPLY a bulk scan to real stock. Very risky (it rewrites
  //                     stock for many SKUs at once) — top-tier only.
  //   stock.allocate    hand unallocated units to owners (one SKU or in bulk),
  //                     edit a physical SKU's total.
  ['stock.sync', 'products'],
  ['stock.sync-apply', 'products'],
  ['stock.allocate', 'products'],
  // The three approval gates. Separate from products.manage on purpose:
  // editing a product and DECIDING whether it goes live are different
  // trusts, and each gate is a different person in the real workflow.
  ['products.moderate', 'products'],
  ['products.callcenter', 'products'],
  ['products.approve', 'products'],
  // Direct publish — collapses all three gates in one click (ProductStatusService
  // #publishDirect). Distinct from `products.moderate/callcenter/approve`: those
  // are per-gate reviewer trusts, this is "skip the pipeline entirely", which is
  // its own, narrower grant.
  ['products.publish', 'products'],
  // The MERCHANT create/edit path — and nothing else. `products.manage` is the
  // staff INFORMATION-page grant: it writes a live product row and, paired with
  // `products.publish`, can skip the pipeline. A merchant never does either. He
  // holds `products.request`: create and edit go into the 3-gate review queue
  // (moderator -> call-center -> admin), the row carries his `merchant_id`, and
  // he cannot submit until every required field is filled. Editing an already
  // -accepted product drops it back to `moderator_approval` — which, since only
  // `accepted_admin` is public, is the "incoming orders freeze until re-approval"
  // the merchant is warned about on Save.
  ['products.request', 'products'],
  // ── Stores / Integrations (015) ────────────────────────────────────────────
  // THREE grants, not the usual two, because an integration is the MERCHANT'S
  // OWN property — unlike a country or a fee profile, which are the platform's.
  //
  //   .view    → my own connections. Every merchant holds it; not a staff grant.
  //   .manage  → create/edit/toggle/rotate my own. Also merchant-held: wiring
  //              up his own store is the ordinary use of the screen.
  //   .viewAll → everybody's. STAFF ONLY, and the only thing that widens scope.
  //
  // Without the third, `.view` would have to mean "the whole platform" for staff
  // and "mine" for merchants — one key with two meanings decided by role, which
  // is how a support agent ends up reading a merchant's webhook configuration
  // because somebody added a role and did not think it through.
  ['integrations.view', 'integrations'],
  ['integrations.manage', 'integrations'],
  ['integrations.viewAll', 'integrations'],
  // Trigger a Google Sheet integration to pull NOW, instead of waiting for the
  // 10-minute poll. A supervisory act — it reads the whole tab forward from the
  // cursor and enqueues real orders — so it is its OWN grant, not folded into
  // `.manage`. Admin/staff hold it by default (the `without(ALL_KEYS, …)` role
  // sets); a merchant does NOT, but it can be granted to one who runs his own
  // sheets. No-op on non-sheet connections.
  ['integrations.fetch', 'integrations'],
  // Google Sheet "Reset": move the sync cursor to a row by hand, optionally
  // wiping every data row of the tab. Destructive on the merchant's own sheet,
  // so ADMIN ONLY — in no seller/agency/moderation set. Seed with
  // `node scripts/sync-permissions.mjs` after deploy or nobody holds it.
  ['integrations.reset', 'integrations'],
  // Split off `.manage` on purpose: a merchant wires up and edits his own store
  // connections (`.manage`), but removing one is a staff-only act. Same shape as
  // the `archive.restore` vs `archive.purge` split — "may change it" and "may
  // destroy it" are different trusts.
  ['integrations.delete', 'integrations'],
  // ── Website Integration → QS Integration (066) ─────────────────────────────
  // ONE grant, deliberately: enter the page and do everything inside it —
  // credentials, test connection, push, sync, settings. Staff/super-admin only;
  // it is in NO seller set. Nothing in the module acts until the master switch
  // in qs_settings is flipped, so holding this key is not itself dangerous.
  ['qs-integration.access', 'website-integration'],
  // (067) Split off `.access` so viewing the page and EDITING its two settings tabs
  // are separate trusts: `.connection` = credentials, scope, test, master switch;
  // `.cron` = schedule, attempts, status words, run-now. Without them the fields
  // render disabled.
  ['qs-integration.connection', 'website-integration'],
  ['qs-integration.cron', 'website-integration'],
  // (082) Custom Platform — outside APIs we push all drop-shipping products to
  // daily. Holds their credentials, so top-tier only (roles.mjs).
  ['custom-platform.access', 'website-integration'],
  // (096) API Access — mints the keys merchants use against the public REST API.
  ['api-access.manage', 'website-integration'],
  // API Manager — the MERCHANT'S own page (key, store, feeds, orders). Granted per
  // user/role by an admin; held by nobody by default. Every call is scoped to the caller.
  ['api-manager.view', 'website-integration'],
  // ── Landing Pages (041) ────────────────────────────────────────────────────
  // Same three-grant scope model as integrations above, because a landing page
  // is likewise a MERCHANT'S OWN property and not platform configuration:
  //
  //   .view    → my own pages. Merchant-held.
  //   .manage  → build and edit my own. Merchant-held: this IS the ordinary
  //              use of the screen, and every save lands in `pending`.
  //   .viewAll → everybody's. Staff only, and the only widening key.
  //
  // Then TWO more, and neither one folds into `.manage`:
  //
  //   .review  → approve / reject somebody's page, and send an approved one
  //              back. It is the act of putting a URL on the public web under
  //              our name, or taking it off while it is spending ad money —
  //              a different trust from editing one.
  //   .publish → skip the queue: save straight to `approved`. Held by staff who
  //              build a page on a merchant's behalf. Deliberately separate from
  //              `.review` so "may approve what others wrote" and "may publish
  //              without anyone reading it" can be granted apart.
  ['landing-pages.view', 'landing-pages'],
  ['landing-pages.manage', 'landing-pages'],
  ['landing-pages.viewAll', 'landing-pages'],
  ['landing-pages.review', 'landing-pages'],
  ['landing-pages.publish', 'landing-pages'],
  // Archiving a page takes a live URL off the web. Staff only, same split as
  // `integrations.delete`.
  ['landing-pages.delete', 'landing-pages'],
  ['archive.view', 'archive'],
  ['archive.restore', 'archive'],
  // Force delete. The one irreversible act in the platform, and the reason it
  // is a THIRD grant rather than part of `archive.restore`: undoing a delete
  // and making it permanent are opposite decisions, and the person trusted with
  // the first is not automatically trusted with the second.
  ['archive.purge', 'archive'],
  // The dashboard-wide audit trail (`activity_log`). Read-only: there is no
  // `.manage` because nothing in the product edits or deletes an activity row —
  // retention is a partition-drop cron, not a user action. Filed under its own
  // `activity` group so the Permissions screen lists it beside Archive under
  // the Access Control area it is reached from.
  ['activity.view', 'activity'],
  // ── Traders / Sellers (057) ────────────────────────────────────────────────
  // Same view/manage split as every other reference-data section. A trader is
  // a supplier identity tied to products and SKUs — reading the list is routine
  // catalog maintenance; creating or editing one changes what is shown on SKU
  // pickers across the whole platform.
  ['traders.view', 'traders'],
  ['traders.manage', 'traders'],
  // Trader wallet (140). Staff only, never a merchant or agency key.
  //   view    read a trader's wallet and a product's "Due Trader" amounts
  //   manage  set the due amounts, approve / hold / reject / correct, and record
  //           money paid out to the trader
  ['traders.wallet.view', 'traders'],
  ['traders.wallet.manage', 'traders'],
  // ── Order Purchases (145) — stock we buy from suppliers ────────────────────
  // Staff only: no merchant, agent or agency role holds any of these.
  //   view               see the section in the sidebar at all
  //   suppliers.contact  read a supplier's phone and email; without it the API
  //                      itself answers "******" everywhere in the section
  //   costs.view         buying prices, tax, delivery fees and margin
  //   orders.editLocked  change products and totals from Processing on, even on a
  //                      finished order; without it they are locked
  //   orders.approve     Payment Approval -> Processing, or reject
  //   orders.finish      the ONE key that raises real stock
  //   orders.reset       undo payments / arrivals / products, and take back stock
  ['purchases.view', 'purchases'],
  ['purchases.analytics.view', 'purchases'],
  ['purchases.wallet.view', 'purchases'],
  ['purchases.suppliers.view', 'purchases'],
  ['purchases.suppliers.manage', 'purchases'],
  ['purchases.suppliers.contact', 'purchases'],
  ['purchases.prices.manage', 'purchases'],
  ['purchases.costs.view', 'purchases'],
  ['purchases.orders.view', 'purchases'],
  ['purchases.orders.create', 'purchases'],
  ['purchases.orders.edit', 'purchases'],
  ['purchases.orders.editLocked', 'purchases'],
  ['purchases.orders.delete', 'purchases'],
  ['purchases.orders.approve', 'purchases'],
  ['purchases.orders.receive', 'purchases'],
  ['purchases.orders.finish', 'purchases'],
  ['purchases.orders.reset', 'purchases'],
  ['purchases.payments.view', 'purchases'],
  ['purchases.payments.manage', 'purchases'],
  ['purchases.payments.void', 'purchases'],
  ['purchases.export', 'purchases'],
  // ── Blog (yallahsell.com/blog + its own dashboard) ─────────────────────────
  // One group, opened from the main sidebar's "Blog" entry in a new tab.
  //   access       see that entry / enter the blog dashboard at all
  //   posts.view   read posts in the admin
  //   posts.manage write drafts, edit, delete
  //   posts.publish go live / schedule / unpublish — split from manage so a
  //                writer can draft without being able to publish
  ['blog.access', 'blog'],
  ['blog.posts.view', 'blog'],
  ['blog.posts.manage', 'blog'],
  ['blog.posts.publish', 'blog'],
  ['blog.categories.manage', 'blog'],
  ['blog.ads.manage', 'blog'],
  ['blog.analytics.view', 'blog'],
  // ── Agencies (127; spec docs/agency/) ──────────────────────────────────────
  // An agency is a merchant that also sees ITS merchants. The *Agency keys
  // below are held by the `agency` role ONLY — never by staff (staff use the
  // *.viewAll family) and never by a plain merchant. A separate key family
  // (instead of granting *.viewAll and filtering afterwards) makes "forgot to
  // scope" fail closed: the agency simply lacks viewAll.
  ['orders.viewAgency', 'agency'],
  ['reports.viewAgency', 'agency'],
  ['products.viewAgency', 'agency'],
  ['wallet.viewAgency', 'agency'],
  ['wallet.bankAccounts.manageAgency', 'agency'],
  ['profile-fees.viewAgency', 'agency'],
  ['margin-profiles.viewAgency', 'agency'],
  ['integrations.viewAgency', 'agency'],
  ['landing-pages.viewAgency', 'agency'],
  ['agency.merchants.view', 'agency'],
  ['agency.merchants.create', 'agency'],
  ['agency.merchants.edit', 'agency'],
  ['agency.merchants.setStatus', 'agency'],
  ['subscriptions.viewOwn', 'agency'],
  ['subscriptions.pay', 'agency'],
  // Staff only: create/configure agencies; manage their subscriptions.
  ['agencies.manage', 'agency'],
  ['subscriptions.manage', 'agency'],
];

/** The agency-only keys (held by the `agency` role, never by staff roles). */
export const AGENCY_ONLY_KEYS = [
  'orders.viewAgency', 'reports.viewAgency', 'products.viewAgency',
  'wallet.viewAgency', 'wallet.bankAccounts.manageAgency',
  'profile-fees.viewAgency', 'margin-profiles.viewAgency',
  'integrations.viewAgency', 'landing-pages.viewAgency',
  'agency.merchants.view', 'agency.merchants.create',
  'agency.merchants.edit', 'agency.merchants.setStatus',
  'subscriptions.viewOwn', 'subscriptions.pay',
];

/**
 * The `agency` role's explicit allow-list (no subtraction). Merchant action
 * rights, widened to its merchant set by the *Agency keys. Deliberately holds
 * NONE of: any *.viewAll, reports.view, users.*, orders.status.*,
 * orders.create/import/reset/markPaid/refund/delete/items.edit, wallet.review/
 * reset, wallet.invoices.settle, profile-fees.manage, margin-profiles.manage,
 * products.manage|stock|skus|publish|delete, roles/permissions/settings/archive.
 * Mirrored in src/authz/agency-scope-permissions.ts (spec asserts the subset).
 */
export const AGENCY_PERMS = [
  'dashboard.view',
  'orders.view', 'orders.export', 'orders.viewAgency', 'nav.merchantsOrders',
  'orders.finance.viewMarketer',
  'reports.viewOwn', 'reports.viewAgency',
  'products.view', 'products.request', 'products.viewAgency',
  'wallet.view', 'wallet.export', 'wallet.viewAgency',
  'wallet.bankAccounts.manageAgency', 'profile.manage',
  'profile-fees.viewAgency', 'margin-profiles.viewAgency',
  'integrations.view', 'integrations.manage', 'integrations.viewAgency',
  'landing-pages.view', 'landing-pages.manage', 'landing-pages.viewAgency',
  'agency.merchants.view', 'agency.merchants.create',
  'agency.merchants.edit', 'agency.merchants.setStatus',
  'subscriptions.viewOwn', 'subscriptions.pay',
];

export const SELLER_PERMS = [
  'dashboard.view',
  // Orders: VIEW ONLY, plus his own profit on them. Server-side scope
  // (merchant_id = me) does the "only mine" half; the absence of every
  // `orders.*` ACTION key does the "look, don't touch" — no status acts, no
  // edit, no create. Any change a merchant wants on an order goes through a
  // request, never a direct grant.
  //   orders.finance.viewMarketer  the ONE finance grant he holds: the
  //     MARKETER's payout lines — HIS money on HIS orders. The operation-cost
  //     and company-share sections of the finance card stay gated away.
  //   orders.export  routine self-service; the sheet rides the same `scopeFor`
  //     predicate as the screen, so it can never carry a row he can't see.
  'orders.view', 'orders.finance.viewMarketer', 'orders.export',
  // Products: see his own service products and use the REQUEST path to add /
  // edit them and their pricing — every change waits on admin approval.
  // Deliberately NOT `products.manage` (staff, writes a live row), NOT
  // `products.stock`, NOT `products.pricing` (he submits requests instead).
  'products.view', 'products.request',
  // Reports — HIS OWN only. `reports.viewOwn` makes the resolver force
  // merchant_id = me on every figure; the sidebar row sits after Products.
  'reports.viewOwn',
  // Clients — only people who ordered from HIM, only his orders' numbers.
  'clients.viewOwn',
  'clients.export',
  'wallet.view', 'wallet.export', 'profile.manage',
  // Add + edit his own store connections directly, like staff. NOT
  // `integrations.delete` (new, staff-only) and NOT `integrations.viewAll`
  // (the see-everyone staff grant).
  'integrations.view', 'integrations.manage',
  // Build his own landing pages and edit them. NOT `.review` / `.publish` — a
  // merchant's page always goes to the queue — and NOT `.viewAll` / `.delete`.
  'landing-pages.view', 'landing-pages.manage',
];
