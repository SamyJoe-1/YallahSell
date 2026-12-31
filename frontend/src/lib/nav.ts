import type { IconName } from "@/components/shell/icons";
import type { MessageKey } from "@/lib/i18n";
import type { SignalSection } from "@/lib/api/signals";

/**
 * Sidebar navigation config — one template for admin & merchant; visibility
 * is permission-driven (RBAC keys from the API), so each role simply sees a
 * different subset. Badge counts arrive via the shell's `badges` map (static
 * demo values today; wired to realtime unread counters later).
 */

/** Public catalog on the products subdomain (same env var the dashboard uses). */
const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

export interface NavLeaf {
  key: string;
  labelKey: MessageKey;
  icon: IconName;
  href: string;
  /** Required permission — omit for always-visible. */
  permission?: string;
  /**
   * Opens in a NEW TAB (target=_blank). Used by "Blog", which leaves this
   * sidebar for the blog's own one — the dashboard stays open behind it.
   */
  external?: boolean;
  /**
   * Which section counter this entry shows, from the API's `SignalSection`
   * vocabulary ("user" | "product" | "order"). Absent = no counter.
   *
   * The shell resolves it against the live map; an entry whose section the
   * viewer has no audience grant for simply gets nothing, which is why a
   * merchant sees the Products row with no number on it.
   */
  badgeKey?: SignalSection;
}

/**
 * Optional behaviour on a group child. `expandsTo` turns the row into a nested
 * toggler (a small chevron + its own sub-list) — only "orderCountries" exists:
 * the countries that have at least one order, under "All Orders".
 */
export interface NavChildExtra {
  expandsTo?: "orderCountries";
  /** Fixed nested rows under this child (Order Purchases: types and statuses). */
  sub?: Array<Pick<NavLeaf, "key" | "labelKey" | "href">>;
}

export interface NavGroup {
  key: string;
  labelKey: MessageKey;
  icon: IconName;
  permission?: string;
  badgeKey?: SignalSection;
  /**
   * Kept in the tree for breadcrumbs and active-route detection, but never
   * rendered as a sidebar row. `visibleSections` drops it; `breadcrumbFor` and
   * `activeGroupKey` still walk `NAV_SECTIONS` raw, so the children's pages keep
   * their crumb and their accordion behaviour.
   */
  hidden?: boolean;
  /** Hitting the group header opens children[0] AND expands the group. */
  children: Array<Pick<NavLeaf, "key" | "labelKey" | "href" | "permission"> & NavChildExtra>;
}

export type NavEntry = NavLeaf | NavGroup;

export interface NavSection {
  key: string;
  labelKey: MessageKey;
  entries: NavEntry[];
}

export function isGroup(e: NavEntry): e is NavGroup {
  return "children" in e;
}

/**
 * Top (scrollable) part of the sidebar.
 *
 * EVERY ENTRY HERE RESOLVES TO A REAL PAGE. Orders, Customers, Leads, Cold
 * sales, Analytics, Marketers, Wallet, Delivery, Warehouses and Integrations
 * were removed: none of them had a route, so they all fell through to the
 * `/dashboard/[...slug]` catch-all and rendered "coming soon".
 *
 * A sidebar that advertises ten pages and delivers three teaches people that
 * the sidebar lies, and after that they stop trusting the entries that DO work.
 * These come back one at a time, as each page ships.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    key: "store",
    labelKey: "nav.store",
    entries: [
      // Get Started is the post-login home: a single page, so a leaf.
      { key: "get-started", labelKey: "nav.getStarted", icon: "rocket", href: "/dashboard/get-started" },
      {
        // The Dashboard toggler holds the three service brand pages the Get
        // Started cards link to. HIDDEN from the sidebar by request — the
        // pages are still reachable from the Get Started cards, and this entry
        // stays in the tree only so those routes keep a breadcrumb and the
        // accordion still resolves. "Reports" now occupies this first slot.
        key: "dashboard",
        labelKey: "nav.dashboard",
        icon: "home",
        hidden: true,
        children: [
          { key: "svc-dropshipping", labelKey: "nav.svcDropshipping", href: "/dashboard/drop-shipping" },
          { key: "svc-yallaship", labelKey: "nav.svcYallaship", href: "/dashboard/yallaship" },
          { key: "svc-yallacare", labelKey: "nav.svcYallacare", href: "/dashboard/yallacare" },
        ],
      },
      {
        // REPORTING — the sidebar's first visible row: the "how are we doing"
        // question, and every section below it is a "change something" answer.
        // Labelled "Analytics" (was "Reports") by owner request. Three pages,
        // ONE grant (`reports.view`): they are three views of the same
        // aggregate, and a role that may read revenue but not the delivery
        // rate behind it is a role nobody has asked for. The standalone
        // `/analytics` prototype page is off the sidebar (still reachable
        // directly, same as `dashboard` above) — it duplicated Insights
        // without real data behind it.
        key: "reports",
        labelKey: "nav.reports",
        icon: "analytics",
        permission: "reports.view",
        children: [
          { key: "reports-overview", labelKey: "nav.reportsOverview", href: "/reports" },
          { key: "reports-stock", labelKey: "nav.stockManagement", href: "/stock-management" },
          { key: "reports-insights", labelKey: "nav.insights", href: "/insights" },
          {
            key: "reports-operation",
            labelKey: "nav.operationPerformance",
            href: "/operation-performance",
          },
          {
            key: "reports-agents",
            labelKey: "nav.agentPerformance",
            href: "/agents-performance",
          },
        ],
      },
      {
        // Per-department entries are ONE page filtered by `?group=`, from
        // USER_GROUPS. Listed manually rather than generated from the roles
        // table because which departments deserve a sidebar row is a
        // navigation decision, not data.
        key: "users",
        labelKey: "nav.users",
        icon: "users",
        permission: "users.view",
        // Self-service sign-ups only — an admin creating a user is not news.
        badgeKey: "user",
        children: [
          { key: "users-all", labelKey: "nav.allUsers", href: "/users" },
          { key: "users-merchants", labelKey: "nav.merchants", href: "/users/merchants" },
          { key: "users-agents", labelKey: "nav.agents", href: "/agents", permission: "agents.view" },
          { key: "users-operation", labelKey: "nav.operation", href: "/users/operation" },
        ],
      },
      {
        // Direct sidebar entry for the operational team only. Admins reach
        // this page from the Users toggler; operational roles have their own
        // `agents.*` grants and may not have `users.view`.
        key: "agents",
        labelKey: "nav.agents",
        icon: "users",
        href: "/agents",
        permission: "agents.view",
      },
      {
        // A toggler since the Services Requests screen landed beside the list:
        // the catalog Services-tab leads are a Products-domain queue, not their
        // own top-level section. Same shape as Users (`?group=`) / Orders
        // (`?view=`) — a header that opens onto children[0] (`/products`).
        key: "products",
        labelKey: "nav.products",
        icon: "products",
        permission: "products.view",
        // Merchant-submitted products only. The counter is scoped server-side
        // by `products.manage`, so a merchant — who holds `products.view` and
        // therefore sees this entry — never gets a number on it.
        badgeKey: "product",
        children: [
          { key: "products-all", labelKey: "nav.allProducts", href: "/products" },
          {
            key: "products-stats",
            labelKey: "nav.productsStats",
            href: "/products/stats",
            permission: "reports.view",
          },
          {
            key: "products-export",
            labelKey: "nav.exportCenter",
            href: "/products/export",
            permission: "exports.create",
          },
          {
            // Admin-only: `service-requests.view` is in no merchant role, and
            // the storefront form that feeds it is a non-auth public surface.
            key: "products-service-requests",
            labelKey: "nav.serviceRequests",
            href: "/service-requests",
            permission: "service-requests.view",
          },
          {
            key: "products-traders",
            labelKey: "nav.traders",
            href: "/traders",
            permission: "traders.view",
          },
        ],
      },
      {
        // A toggler, not a leaf: the children are ONE page (`/orders`) sliced
        // by `?view=`, exactly like Users' `?group=`. "My Orders" is the
        // caller's assigned queue (agent_id = me); the status views are the
        // coarse groups (Processing = processing + no_answer, Shipping = wfd +
        // dip). A call-center agent without `orders.viewAll` is already scoped
        // to their own rows server-side, so for them every view reads as
        // "…of mine".
        key: "orders",
        labelKey: "nav.orders",
        icon: "orders",
        permission: "orders.view",
        // The red counter: orders that arrived from OUTSIDE the staff in the
        // last 48h and this viewer has not acknowledged. Keyed to the backend's
        // SignalSection vocabulary, not to this entry's `key` — the two happen
        // to match today and are different things (one is a nav slot, the other
        // is a domain), so the mapping is stated rather than assumed.
        badgeKey: "order",
        children: [
          { key: "orders-all", labelKey: "nav.ordersAll", href: "/orders", expandsTo: "orderCountries" },
          // Everything below "All Orders" is a WORK queue — it only makes sense
          // for someone who actually handles orders. A merchant just watches
          // his own, so for him the section is the one "All Orders" row
          // (already scoped to his rows server-side) and nothing else.
          // `orders.status.advance` is the "I work orders" grant (agents,
          // supervisors, admins hold it; a merchant does not), so gating on it
          // hides these from the merchant without changing what any staff role
          // sees. `orders-unassigned` keeps its stricter `orders.viewAll`.
          {
            key: "orders-mine",
            labelKey: "nav.ordersMine",
            href: "/orders?view=mine",
            permission: "orders.status.advance",
          },
          {
            key: "orders-unassigned",
            labelKey: "nav.ordersUnassigned",
            href: "/orders?view=unassigned",
            // Agents without viewAll are already scoped to their own rows, so
            // "no operator" would always be empty for them — hide it.
            permission: "orders.viewAll",
          },
          { key: "orders-pending", labelKey: "nav.ordersPending", href: "/orders?view=pending", permission: "orders.status.advance" },
          { key: "orders-delayed", labelKey: "nav.ordersDelayed", href: "/orders?view=delayed", permission: "orders.status.advance" },
          { key: "orders-shipping", labelKey: "nav.ordersShipping", href: "/orders?view=shipping", permission: "orders.status.advance" },
          { key: "orders-delivered", labelKey: "nav.ordersDelivered", href: "/orders?view=delivered", permission: "orders.status.advance" },
          { key: "orders-returned", labelKey: "nav.ordersReturned", href: "/orders?view=returned", permission: "orders.status.advance" },
          { key: "orders-failed-shipping", labelKey: "nav.ordersFailedShipping", href: "/orders?view=failed", permission: "orders.failedShipping.view" },
          // Last row on purpose: a lookup tool, not a queue. Open to anyone who
          // can see orders; the server scopes which AWBs they may read.
          { key: "orders-tracking", labelKey: "nav.shipmentTracking", href: "/shipment-tracking" },
        ],
      },
      {
        // 145: buying stock from suppliers. Staff only; every row has its own key.
        key: "order-purchases",
        labelKey: "pur.title",
        icon: "cart",
        permission: "purchases.view",
        children: [
          { key: "pur-analytics", labelKey: "nav.analytics", href: "/order-purchases/analytics", permission: "purchases.analytics.view" },
          { key: "pur-wallet", labelKey: "nav.wallet", href: "/order-purchases/wallet", permission: "purchases.wallet.view" },
          { key: "pur-suppliers", labelKey: "pur.nav.suppliers", href: "/order-purchases/suppliers", permission: "purchases.suppliers.view" },
          {
            key: "pur-products",
            labelKey: "nav.products",
            href: "/order-purchases/products",
            sub: [
              { key: "pur-products-ds", labelKey: "pur.kind.dropshipping", href: "/order-purchases/products?view=dropshipping" },
              { key: "pur-products-service", labelKey: "pur.kind.service", href: "/order-purchases/products?view=service" },
              { key: "pur-products-cold", labelKey: "pur.kind.cold", href: "/order-purchases/products?view=cold" },
            ],
          },
          {
            key: "pur-orders",
            labelKey: "nav.orders",
            href: "/order-purchases/orders",
            permission: "purchases.orders.view",
            sub: [
              { key: "pur-orders-all", labelKey: "pur.nav.all", href: "/order-purchases/orders" },
              { key: "pur-orders-pending", labelKey: "pur.status.pending", href: "/order-purchases/orders?view=pending" },
              { key: "pur-orders-approval", labelKey: "pur.status.payment_approval", href: "/order-purchases/orders?view=payment_approval" },
              { key: "pur-orders-processing", labelKey: "pur.status.processing", href: "/order-purchases/orders?view=processing" },
              { key: "pur-orders-finished", labelKey: "pur.status.finished", href: "/order-purchases/orders?view=finished" },
            ],
          },
        ],
      },
      {
        // CLIENTS (123) — the customers behind the orders. ONE page (/clients)
        // sliced by `?view=`, like Orders. Active / Junk / Fresh / Hidden are
        // staff views of the global list; the merchant sidebar below lists only
        // the three he can use (his own clients, his own numbers).
        key: "clients",
        labelKey: "nav.clients",
        icon: "users",
        permission: "clients.view",
        children: [
          { key: "clients-all", labelKey: "nav.clientsAll", href: "/clients" },
          { key: "clients-active", labelKey: "nav.clientsActive", href: "/clients?view=active" },
          { key: "clients-junk", labelKey: "nav.clientsJunk", href: "/clients?view=junk" },
          { key: "clients-fresh", labelKey: "nav.clientsFresh", href: "/clients?view=fresh" },
          { key: "clients-hidden", labelKey: "nav.clientsHidden", href: "/clients?view=hidden" },
          // Last row: group management (create / rename / delete / assign to agents).
          { key: "clients-groups", labelKey: "nav.clientsGroups", href: "/clients/groups", permission: "clients.groups" },
        ],
      },
      {
        // An AGENT's Clients: only the clients of the groups assigned to him. Staff
        // already have the full group above, so visibleSections drops this one for
        // anyone holding clients.view.
        key: "clients-agent",
        labelKey: "nav.clients",
        icon: "users",
        permission: "clients.viewGroups",
        children: [
          { key: "clients-all", labelKey: "nav.clientsAll", href: "/clients" },
          { key: "clients-active", labelKey: "nav.clientsActive", href: "/clients?view=active" },
          { key: "clients-junk", labelKey: "nav.clientsJunk", href: "/clients?view=junk" },
          { key: "clients-fresh", labelKey: "nav.clientsFresh", href: "/clients?view=fresh" },
        ],
      },
      {
        // COLD ORDERS — the company's own ("YallahSell Merchants") accounts'
        // orders, the SAME queue mounted at /orders/cold. Admin dashboard only:
        // gated on `orders.viewAll`, and the merchant sidebar below is a
        // separate hand-written list that never includes it. The set of accounts
        // is configured on Settings; the route alone decides in/out (see
        // `lib/orders-scope.ts`).
        key: "cold-orders",
        labelKey: "nav.coldOrders",
        icon: "leads",
        permission: "orders.view",
        children: [
          { key: "cold-all", labelKey: "nav.ordersAll", href: "/orders/cold" },
          { key: "cold-mine", labelKey: "nav.ordersMine", href: "/orders/cold?view=mine", permission: "orders.status.advance" },
          { key: "cold-unassigned", labelKey: "nav.ordersUnassigned", href: "/orders/cold?view=unassigned", permission: "orders.viewAll" },
          { key: "cold-pending", labelKey: "nav.ordersPending", href: "/orders/cold?view=pending", permission: "orders.status.advance" },
          { key: "cold-delayed", labelKey: "nav.ordersDelayed", href: "/orders/cold?view=delayed", permission: "orders.status.advance" },
          { key: "cold-shipping", labelKey: "nav.ordersShipping", href: "/orders/cold?view=shipping", permission: "orders.status.advance" },
          { key: "cold-delivered", labelKey: "nav.ordersDelivered", href: "/orders/cold?view=delivered", permission: "orders.status.advance" },
          { key: "cold-returned", labelKey: "nav.ordersReturned", href: "/orders/cold?view=returned", permission: "orders.status.advance" },
        ],
      },
      {
        // MERCHANTS ORDERS — exactly four pages, one per order type (Dropshipping /
        // Call Center / Logistic / Full Operation), each the normal queue (every
        // country, in-house accounts left out) at /orders/merchants?type=<type>. SIDEBAR VISIBILITY
        // ONLY: `nav.merchantsOrders` is a show/hide switch on the Roles screen,
        // so the call-center team can have the row and an admin can untick it.
        // It authorises nothing — the API scopes the rows exactly as on /orders.
        key: "merchants-orders",
        labelKey: "nav.merchantsOrders",
        icon: "storefront",
        permission: "nav.merchantsOrders",
        children: [
          { key: "merchants-drop-shipping", labelKey: "nav.merchantsDropshipping", href: "/orders/merchants?type=drop_shipping" },
          { key: "merchants-call-center", labelKey: "nav.merchantsCallCenter", href: "/orders/merchants?type=call_center" },
          { key: "merchants-logistic", labelKey: "nav.merchantsLogistic", href: "/orders/merchants?type=logistic" },
          { key: "merchants-full-operation", labelKey: "nav.merchantsFullOperation", href: "/orders/merchants?type=full_operation" },
        ],
      },
      {
        // A single page, own numbers only (agent_id = me), for the agent and
        // supervisor roles — the only two roles granted `reports.viewOwnAgent`.
        // Reuses the same `insights`/`agentsPerformance` queries as the staff
        // `/insights` and `/agents-performance` pages, forced server-side to
        // one agent, so it is a leaf, not a toggler.
        key: "analytics-mine",
        labelKey: "nav.myAnalytics",
        icon: "analytics",
        href: "/analytics",
        permission: "reports.viewOwnAgent",
      },
    ],
  },
  {
    key: "platform",
    labelKey: "nav.platform",
    entries: [
      {
        // Finance holds what the platform CHARGES, as opposed to Countries,
        // which holds what it costs us. A toggler because Payouts and Invoices
        // land under this same header — putting a child at the top level would
        // mean moving its URL later, and a bookmarked dashboard URL is not free
        // to move.
        key: "finance",
        labelKey: "nav.finance",
        icon: "wallet",
        children: [
          {
            // 046 / 052 — every merchant with a non-zero wallet balance, in
            // either direction. Negative → "Paid" records a payment. Positive →
            // "Pay out" records a withdrawal. A merchant's own request lands
            // here as Review. The page also carries the fleet-wide "Reset all
            // wallets" action (`wallet.reset`).
            key: "finance-wallets",
            labelKey: "nav.wallets",
            href: "/wallets",
            permission: "wallet.invoices.view",
          },
          {
            // The all-users transaction feed. Replaced the staff "Wallet" row,
            // which only ever showed the admin's OWN (empty) wallet — a wallet
            // is per user and staff don't have order flow. A merchant's wallet
            // is still reached from the Users table's Wallet row action
            // (`/wallet?userId=`); that route is untouched.
            key: "finance-transactions",
            labelKey: "nav.transactions",
            href: "/transactions",
            permission: "wallet.viewAll",
          },
          {
            key: "finance-bank-accounts",
            labelKey: "nav.bankAccounts",
            href: "/bank-accounts",
            permission: "wallet.bankAccounts.manage",
          },
          {
            key: "finance-profile-fees",
            labelKey: "nav.profileFees",
            href: "/profile-fees",
            permission: "profile-fees.view",
          },
          {
            // All merchants' transactions with the fees as our profit. Read-only.
            key: "finance-company-wallet",
            labelKey: "nav.companyWallet",
            href: "/yallahsell-wallet",
            permission: "wallet.company.view",
          },
          {
            // The per-country up-sell / cross-sell margin policy (037): the
            // floor an add-on line may not go under, and the drop-shipping
            // auto-fill amount. Sits beside Profile Fees because it is the same
            // shape of thing — a named, per-country price rule.
            key: "finance-margin-profiles",
            labelKey: "nav.marginProfiles",
            href: "/margin-profiles",
            permission: "margin-profiles.view",
          },
          {
            // 131 — what agencies pay us (staff review their payment claims).
            key: "finance-subscriptions",
            labelKey: "nav.subscriptions",
            href: "/subscriptions",
            permission: "subscriptions.manage",
          },
        ],
      },
      {
        key: "countries",
        labelKey: "nav.countries",
        icon: "delivery",
        permission: "countries.view",
        children: [
          { key: "countries-all", labelKey: "nav.allCountries", href: "/countries" },
          { key: "countries-cities", labelKey: "nav.cities", href: "/cities", permission: "cities.view" },
          { key: "countries-areas", labelKey: "nav.areas", href: "/areas", permission: "areas.view" },
          { key: "countries-rates", labelKey: "nav.exchangeRates", href: "/exchange-rates" },
          { key: "countries-lanes", labelKey: "nav.shippingLanes", href: "/shipping-lanes" },
        ],
      },
      {
        // STORES — where a merchant's own selling channels live, as opposed to
        // Content (what the platform publishes) and Countries (where it
        // operates). A toggler with one child today because Domains and
        // Storefronts land under this same header; making Integrations a
        // top-level leaf would mean moving its URL later, and a dashboard URL
        // people have bookmarked is not free to move — the same reasoning that
        // put Profile Fees under Finance.
        key: "stores",
        labelKey: "nav.stores",
        icon: "marketers",
        children: [
          {
            key: "stores-integrations",
            labelKey: "nav.integrations",
            href: "/integrations",
            permission: "integrations.view",
          },
          {
            // 086 — staff see EVERY merchant's store as a table; a row opens
            // that store's hub. Merchants get "My store" instead (their nav
            // below). `/landing-pages` stays routable for the review queue.
            key: "stores-all",
            labelKey: "nav.allStores",
            href: "/stores",
            permission: "landing-pages.viewAll",
          },
        ],
      },
      {
        // WEBSITE INTEGRATION (066) — carrier/fulfilment integrations. One page
        // today (QS), one permission for the whole group: a viewer without
        // `qs-integration.access` sees neither the toggler nor its child.
        key: "website-integration",
        labelKey: "nav.websiteIntegration",
        icon: "globe",
        // No group-level key: the group shows when ANY child is visible
        // (visibleSections drops a group whose children are all denied).
        children: [
          {
            key: "website-integration-qs",
            labelKey: "nav.qsIntegration",
            href: "/website-integration/qs",
            permission: "qs-integration.access",
          },
          {
            // 096 + 082 — public-API keys AND Custom Platform stores, merged.
            key: "website-integration-api-access",
            labelKey: "nav.apiAccess",
            href: "/website-integration/api-access",
            permission: "api-access.manage",
          },
        ],
      },
      {
        // Catalog CONTENT, distinct from the Products list: these are the
        // groupings and artwork the storefront navigates by, not the goods.
        key: "content",
        labelKey: "nav.content",
        icon: "globe",
        children: [
          { key: "content-categories", labelKey: "nav.categories", href: "/categories", permission: "categories.view" },
          { key: "content-collections", labelKey: "nav.collections", href: "/collections", permission: "collections.view" },
          { key: "content-banners", labelKey: "nav.banners", href: "/banners", permission: "banners.view" },
        ],
      },
      {
        // ONE toggler, not two sidebar rows: Roles and Permissions are the
        // same domain (who can do what) viewed from two angles, so they share
        // one "Access Control" group the way Countries shares one group
        // across its three sub-pages above.
        key: "access-control",
        labelKey: "nav.accessControl",
        icon: "lock",
        children: [
          // The audit trail for every section, read-only, behind its own grant.
          { key: "access-activity", labelKey: "nav.activityLogs", href: "/activity-logs", permission: "activity.view" },
          { key: "access-roles", labelKey: "nav.roles", href: "/roles", permission: "roles.view" },
          { key: "access-permissions", labelKey: "nav.permissions", href: "/permissions", permission: "permissions.view" },
        ],
      },
      {
        // ARCHIVE — its own toggler, not a Settings child, because it is a
        // full section: one page per archivable thing, each a batch table with
        // the shared filter bar + bulk Restore / Delete-forever. Every child is
        // `/archive?entity=<key>` (the `EntityKey`s in the backend cascade
        // plans), folded into the loader exactly like Orders' `?view=`. No "All"
        // child on purpose — the unfiltered `/archive` still exists as a route
        // (and the header opens children[0]), it just has no sidebar row. Every
        // child rides `archive.view`, so the group is gated once on the parent.
        key: "archive",
        labelKey: "nav.archive",
        icon: "archive",
        permission: "archive.view",
        children: [
          { key: "archive-orders", labelKey: "nav.archiveOrders", href: "/archive?entity=order" },
          { key: "archive-users", labelKey: "nav.archiveUsers", href: "/archive?entity=user" },
          { key: "archive-products", labelKey: "nav.archiveProducts", href: "/archive?entity=product" },
          { key: "archive-offers", labelKey: "nav.archiveOffers", href: "/archive?entity=offer" },
          { key: "archive-skus", labelKey: "nav.archiveSkus", href: "/archive?entity=sku" },
          { key: "archive-categories", labelKey: "nav.archiveCategories", href: "/archive?entity=category" },
          { key: "archive-collections", labelKey: "nav.archiveCollections", href: "/archive?entity=collection" },
          { key: "archive-banners", labelKey: "nav.archiveBanners", href: "/archive?entity=banner" },
          { key: "archive-countries", labelKey: "nav.archiveCountries", href: "/archive?entity=country" },
          { key: "archive-lanes", labelKey: "nav.archiveLanes", href: "/archive?entity=lane" },
          { key: "archive-integrations", labelKey: "nav.archiveIntegrations", href: "/archive?entity=integration" },
          { key: "archive-roles", labelKey: "nav.archiveRoles", href: "/archive?entity=role" },
          { key: "archive-permissions", labelKey: "nav.archivePermissions", href: "/archive?entity=permission" },
          { key: "archive-service-requests", labelKey: "nav.archiveServiceRequests", href: "/archive?entity=serviceRequest" },
        ],
      },
      {
        // Blog — its own dashboard (same shell, its own sidebar: BLOG_NAV_SECTIONS),
        // opened in a new tab. One grant gates the entry; each blog page then
        // checks its own `blog.*` key.
        key: "blog",
        labelKey: "nav.blog",
        icon: "penPaper",
        href: "/blog-admin",
        permission: "blog.access",
        external: true,
      },
      {
        // Last entry of the sidebar: collapsible "Settings" toggler holding the
        // former bottom-bar pages (that slot is now the contact widget).
        key: "settings",
        labelKey: "nav.settings",
        icon: "settings",
        children: [
          // UNGATED, and it is the only child here that is. Everybody has an
          // account, so requiring a permission would mean granting `users.view`
          // — the staff-directory grant — to every merchant just to let them
          // see their own page. It also gives `/account` a breadcrumb, which a
          // route absent from this tree does not get.
          { key: "my-account", labelKey: "nav.myAccount", href: "/account" },
          { key: "settings-general", labelKey: "nav.settings", href: "/dashboard/settings", permission: "settings.manage" },
          { key: "app-logs", labelKey: "nav.appLogs", href: "/dashboard/logs", permission: "logs.view" },
          { key: "perf-logs", labelKey: "nav.perfLogs", href: "/dashboard/perf-logs", permission: "logs.view" },
          { key: "cache", labelKey: "nav.cache", href: "/dashboard/cache", permission: "cache.flush" },
        ],
      },
    ],
  },
];

/**
 * The merchant sidebar is a FIXED, curated list — not a permission-filtered
 * slice of the staff template. A merchant's navigation is a product decision
 * (these seven destinations, in this order), so it is spelled out here rather
 * than derived: no RBAC key can add or remove a row, and nothing done to the
 * staff tree above can shift what a seller sees.
 *
 *   Get Started · Dashboard (3 service pages) · Profile · Wallet ·
 *   Orders (All / Pending / Processing / Shipping / Returned) · Products (My Products / Drop Marketplace) ·
 *   Reports (Overview / Stock Management) · Stores (Integrations / Landing Pages) ·
 *   Invoices (My Invoices / Bank Accounts) — pinned last
 *
 * One section, no header. Every href here already resolves to a real page.
 */
const MERCHANT_SECTIONS: NavSection[] = [
  {
    key: "merchant",
    labelKey: "nav.store",
    entries: [
      { key: "get-started", labelKey: "nav.getStarted", icon: "rocket", href: "/dashboard/get-started" },
      {
        key: "dashboard",
        labelKey: "nav.dashboard",
        icon: "home",
        children: [
          { key: "svc-dropshipping", labelKey: "nav.svcDropshipping", href: "/dashboard/drop-shipping" },
          { key: "svc-yallaship", labelKey: "nav.svcYallaship", href: "/dashboard/yallaship" },
          { key: "svc-yallacare", labelKey: "nav.svcYallacare", href: "/dashboard/yallacare" },
        ],
      },
      { key: "profile", labelKey: "nav.profile", icon: "user", href: "/account" },
      { key: "wallet", labelKey: "nav.wallet", icon: "wallet", href: "/wallet" },
      {
        key: "orders",
        labelKey: "nav.orders",
        icon: "orders",
        badgeKey: "order",
        children: [
          { key: "orders-all", labelKey: "nav.ordersAll", href: "/orders", expandsTo: "orderCountries" },
          { key: "orders-pending", labelKey: "nav.ordersPending", href: "/orders?view=pending" },
          { key: "orders-delayed", labelKey: "nav.ordersDelayed", href: "/orders?view=delayed" },
          { key: "orders-shipping", labelKey: "nav.ordersShipping", href: "/orders?view=shipping" },
          { key: "orders-delivered", labelKey: "nav.ordersDelivered", href: "/orders?view=delivered" },
          { key: "orders-returned", labelKey: "nav.ordersReturned", href: "/orders?view=returned" },
          // Last row, like the staff sidebar. The merchant list is curated, so it
          // is NOT inherited from the staff tree — it has to be added here too.
          // The server only lets him read AWBs of his own orders.
          { key: "orders-tracking", labelKey: "nav.shipmentTracking", href: "/shipment-tracking" },
        ],
      },
      {
        key: "clients",
        labelKey: "nav.clients",
        icon: "users",
        permission: "clients.viewOwn",
        children: [
          { key: "clients-all", labelKey: "nav.clientsAll", href: "/clients" },
          { key: "clients-active", labelKey: "nav.clientsActive", href: "/clients?view=active" },
          { key: "clients-junk", labelKey: "nav.clientsJunk", href: "/clients?view=junk" },
        ],
      },
      {
        // A toggler: "My Products" is the merchant's own list (the header opens
        // onto children[0]); "Drop Marketplace" is the public catalog on the
        // products subdomain, which used to be a header button on that list.
        key: "products",
        labelKey: "nav.products",
        icon: "products",
        badgeKey: "product",
        children: [
          { key: "products-mine", labelKey: "nav.myProducts", href: "/products" },
          { key: "products-drop-marketplace", labelKey: "nav.dropMarketplace", href: PRODUCTS_URL },
        ],
      },
      {
        // Reports — a TOGGLER for the merchant now: the money view, Stock
        // Management, and Insights. All three are force-scoped to this
        // merchant server-side (`reports.viewOwn`) — his orders, his SKUs
        // only — and hide the "Merchant"/"Agent" filters and the (staff-only)
        // call-center leaderboard for him. Analytics / Agent performance stay
        // staff-only.
        key: "reports",
        labelKey: "nav.reports",
        icon: "analytics",
        children: [
          { key: "reports-overview", labelKey: "nav.reportsOverview", href: "/reports" },
          { key: "reports-stock", labelKey: "nav.stockManagement", href: "/stock-management" },
          { key: "reports-insights", labelKey: "nav.insights", href: "/insights" },
        ],
      },
      {
        // Stores is a TOGGLER for a merchant too now (041). It was a leaf
        // straight to Integrations while that was the only thing under it;
        // Landing Pages is the second, and a header that opens onto one of two
        // pages while hiding the other is worse than one extra click.
        key: "stores",
        labelKey: "nav.stores",
        icon: "marketers",
        children: [
          { key: "stores-integrations", labelKey: "nav.integrations", href: "/integrations" },
          { key: "stores-my-store", labelKey: "nav.myStore", href: "/my-store" },
          { key: "stores-api-manager", labelKey: "nav.apiManager", href: "/api-manager", permission: "api-manager.view" },
        ],
      },
      {
        // 046 — the merchant's own invoice (his negative wallet balance) and
        // the bank accounts payments run through. He can only REQUEST a
        // payment; an admin approves it. Merchant column dropped on both pages.
        // Pinned to the BOTTOM of the merchant sidebar by request.
        key: "invoices",
        labelKey: "nav.invoices",
        icon: "wallet",
        children: [
          { key: "my-invoices", labelKey: "nav.allInvoices", href: "/my-invoices" },
          { key: "my-bank-accounts", labelKey: "nav.bankAccounts", href: "/my-bank-accounts" },
        ],
      },
    ],
  },
];

/**
 * The agency sidebar (127) — a FIXED, curated list like the merchant one. An
 * agency is "a merchant that also sees its merchants": every page below is
 * server-scoped to its merchant set, and none of them carries an order/product
 * mutation. Not present on purpose: Users, Cold Orders, Countries, Website
 * Integration, Content, Access Control, Archive, Blog, Settings, Agent
 * Performance, Service Requests, Traders.
 */
const AGENCY_SECTIONS: NavSection[] = [
  {
    key: "agency",
    labelKey: "nav.store",
    entries: [
      { key: "get-started", labelKey: "nav.getStarted", icon: "rocket", href: "/dashboard/get-started" },
      {
        key: "reports",
        labelKey: "nav.reports",
        icon: "analytics",
        children: [
          { key: "reports-overview", labelKey: "nav.reportsOverview", href: "/reports" },
          { key: "reports-stock", labelKey: "nav.stockManagement", href: "/stock-management" },
          { key: "reports-insights", labelKey: "nav.insights", href: "/insights" },
          { key: "reports-operation", labelKey: "nav.operationPerformance", href: "/operation-performance" },
        ],
      },
      { key: "agency-merchants", labelKey: "nav.merchants", icon: "marketers", href: "/merchants", permission: "agency.merchants.view" },
      { key: "products", labelKey: "nav.products", icon: "products", href: "/products" },
      {
        key: "orders",
        labelKey: "nav.orders",
        icon: "orders",
        permission: "orders.viewAgency",
        children: [
          { key: "agency-drop-shipping", labelKey: "nav.merchantsDropshipping", href: "/orders/merchants?type=drop_shipping" },
          { key: "agency-call-center", labelKey: "nav.merchantsCallCenter", href: "/orders/merchants?type=call_center" },
          { key: "agency-logistic", labelKey: "nav.merchantsLogistic", href: "/orders/merchants?type=logistic" },
          { key: "agency-full-operation", labelKey: "nav.merchantsFullOperation", href: "/orders/merchants?type=full_operation" },
        ],
      },
      {
        key: "finance",
        labelKey: "nav.finance",
        icon: "wallet",
        children: [
          { key: "finance-wallets", labelKey: "nav.wallets", href: "/wallets", permission: "wallet.viewAgency" },
          { key: "finance-transactions", labelKey: "nav.transactions", href: "/transactions", permission: "wallet.viewAgency" },
          { key: "finance-bank-accounts", labelKey: "nav.bankAccounts", href: "/bank-accounts", permission: "wallet.bankAccounts.manageAgency" },
          { key: "finance-profile-fees", labelKey: "nav.profileFees", href: "/profile-fees", permission: "profile-fees.viewAgency" },
          { key: "finance-margin-profiles", labelKey: "nav.marginProfiles", href: "/margin-profiles", permission: "margin-profiles.viewAgency" },
          { key: "finance-subscriptions", labelKey: "nav.subscriptions", href: "/subscriptions", permission: "subscriptions.viewOwn" },
        ],
      },
      {
        key: "stores",
        labelKey: "nav.stores",
        icon: "marketers",
        children: [
          { key: "stores-integrations", labelKey: "nav.integrations", href: "/integrations" },
          { key: "stores-all", labelKey: "nav.allStores", href: "/stores", permission: "landing-pages.viewAgency" },
        ],
      },
      {
        // I9 — the agency pays its own fee bill and has its own account.
        key: "my-account-group",
        labelKey: "nav.myAccount",
        icon: "user",
        children: [
          { key: "my-account", labelKey: "nav.myAccount", href: "/account" },
          { key: "my-wallet", labelKey: "nav.wallet", href: "/wallet" },
          { key: "my-invoices", labelKey: "nav.allInvoices", href: "/my-invoices" },
          { key: "my-bank-accounts", labelKey: "nav.bankAccounts", href: "/my-bank-accounts" },
        ],
      },
    ],
  },
];

/**
 * The Blog dashboard's sidebar (every route under /blog-admin). Same shell,
 * same permission filter — just a different tree. The last entry leads back.
 */
export const BLOG_NAV_SECTIONS: NavSection[] = [
  {
    key: "blog",
    labelKey: "nav.blog",
    entries: [
      { key: "blog-overview", labelKey: "nav.blogAnalytics", icon: "chartUp", href: "/blog-admin", permission: "blog.analytics.view" },
      { key: "blog-posts", labelKey: "nav.blogPosts", icon: "penPaper", href: "/blog-admin/posts", permission: "blog.posts.view" },
      { key: "blog-new", labelKey: "nav.blogNewPost", icon: "rocket", href: "/blog-admin/posts/new", permission: "blog.posts.manage" },
      { key: "blog-categories", labelKey: "nav.blogCategories", icon: "archive", href: "/blog-admin/categories", permission: "blog.categories.manage" },
      { key: "blog-ads", labelKey: "nav.blogAds", icon: "target", href: "/blog-admin/ads", permission: "blog.ads.manage" },
    ],
  },
  {
    key: "blog-exit",
    labelKey: "nav.store",
    entries: [{ key: "blog-back", labelKey: "nav.backToDashboard", icon: "arrowLeft", href: "/dashboard/get-started" }],
  },
];

export function isBlogAdminPath(pathname: string): boolean {
  return pathname === "/blog-admin" || pathname.startsWith("/blog-admin/");
}

/**
 * Filter nav by the user's effective permission set. Groups are filtered at the
 * child level too, and a group whose children are all denied disappears — so a
 * toggler never opens onto a 403.
 *
 * A merchant bypasses all of that: they get {@link MERCHANT_SECTIONS} verbatim.
 */
export function visibleSections(
  permissions: string[],
  roleKey?: string | null,
  source: NavSection[] = NAV_SECTIONS,
): NavSection[] {
  const has = (p?: string) => !p || permissions.includes(p);
  if ((roleKey === "merchant" || roleKey === "agency") && source === NAV_SECTIONS) {
    const fixed = roleKey === "agency" ? AGENCY_SECTIONS : MERCHANT_SECTIONS;
    // The merchant menu is a fixed list, but an entry that DECLARES a permission (e.g. API Manager,
    // granted per user/role) must still be hidden without it. Entries with no permission are untouched.
    return fixed.map((s) => ({
      ...s,
      entries: s.entries
        .filter((e) => has(e.permission))
        .map((e) => (isGroup(e) ? { ...e, children: e.children.filter((c) => has(c.permission)) } : e))
        .filter((e) => !isGroup(e) || e.children.length > 0),
    })).filter((s) => s.entries.length > 0);
  }
  return source.map((s) => ({
    ...s,
    entries: s.entries
      // `hidden` groups (the "Dashboard" service-pages toggler) stay in the
      // tree for breadcrumbs / active-route detection but never render a row.
      .filter((e) => !(isGroup(e) && e.hidden))
      .filter((e) => has(e.permission))
      // Direct Agents row only when the user can NOT open the Users toggler (which already lists
      // Agents inside): `users.view` ⇒ inside the toggler only; no `users.view` ⇒ outside only.
      .filter((e) => e.key !== "agents" || !permissions.includes("users.view"))
      // The agent's Clients group is for people WITHOUT the staff one.
      .filter((e) => e.key !== "clients-agent" || !permissions.includes("clients.view"))
      .map((e) => (isGroup(e) ? { ...e, children: e.children.filter((c) => has(c.permission)) } : e))
      .filter((e) => !isGroup(e) || e.children.length > 0),
  })).filter((s) => s.entries.length > 0);
}

/**
 * Breadcrumb labels for known routes (grows with real pages).
 *
 * The root crumb is "Dashboard", and one of the GROUPS is now also called
 * Dashboard (it holds the three service brand pages). On `/dashboard/drop-shipping`
 * that produced ["nav.dashboard", "nav.dashboard", "nav.svcDropshipping"] —
 * rendered as "Dashboard › Dashboard › Dropshipping", and React reported the
 * duplicate key it caused. The parent crumb is therefore skipped when it would
 * simply repeat the crumb before it.
 */
/** One breadcrumb node. `href` present ⇒ it renders as a link (unless it is the
 * last crumb, which is always plain text — you don't link the page you're on). */
export interface Crumb {
  labelKey: MessageKey;
  href?: string;
}

/**
 * Deep pages that live UNDER a section list (a create / edit / sub-tab screen)
 * and earn their own trailing crumb after the — now clickable — section crumb.
 *
 * First regex to match `pathname` wins. A deep route that is not listed still
 * gets its clickable parent crumb; it just has no leaf label of its own. Every
 * label here is an existing i18n key, so nothing needs translating.
 */
const LEAF_CRUMBS: Array<[RegExp, MessageKey]> = [
  [/^\/products\/create$/, "act.addProduct"],
  [/^\/products\/[^/]+\/edit$/, "act.edit"],
  [/^\/products\/[^/]+\/skus$/, "col.skus"],
  [/^\/orders\/create$/, "act.createOrder"],
  [/^\/orders\/import$/, "act.importOrders"],
  [/^\/orders\/cold\/create$/, "act.createOrder"],
  [/^\/orders\/cold\/import$/, "act.importOrders"],
  [/^\/orders\/merchants\/create$/, "act.createOrder"],
  [/^\/orders\/merchants\/import$/, "act.importOrders"],
  [/^\/clients\/import$/, "act.importClients"],
  [/^\/categories\/[^/]+\/edit$/, "act.edit"],
  [/^\/collections\/[^/]+\/edit$/, "act.edit"],
  [/^\/banners\/[^/]+\/edit$/, "act.edit"],
  [/^\/users\/create$/, "act.addUser"],
  [/^\/users\/[^/]+\/edit$/, "act.edit"],
  [/^\/integrations\/create$/, "act.addIntegration"],
  [/^\/integrations\/[^/]+\/edit$/, "act.edit"],
  [/^\/profile-fees\/create$/, "act.addProfileFee"],
  [/^\/roles\/[^/]+\/permissions$/, "nav.permissions"],
  [/^\/traders\/[^/]+\/wallet$/, "nav.wallet"],
  [/^\/order-purchases\/suppliers\/create$/, "pur.addSupplier"],
  [/^\/order-purchases\/suppliers\/[^/]+\/edit$/, "act.edit"],
  [/^\/order-purchases\/suppliers\/[^/]+\/wallet$/, "nav.wallet"],
  [/^\/order-purchases\/orders\/create$/, "pur.newOrder"],
  [/^\/order-purchases\/orders\/[^/]+$/, "act.edit"],
];

/**
 * `search` disambiguates routes that share a pathname and differ only by
 * query — e.g. `/users` (All Users) vs `/users?group=operations`
 * (Operations). Without it, both always matched on pathname alone and the
 * first one (All Users) won regardless of which department was actually
 * open.
 *
 * Every crumb except the last carries an `href` and is rendered as a link, so
 * that from `/products/create` a click on "Products" lands on the list. The
 * section crumb is linked only when the current page sits BENEATH it — on the
 * list page itself it is the last crumb and stays plain.
 */
export function breadcrumbFor(pathname: string, search = ""): Crumb[] {
  const crumbs: Crumb[] = [{ labelKey: "nav.dashboard", href: "/dashboard" }];
  const all: Array<{
    href: string;
    labelKey: MessageKey;
    parent?: MessageKey;
    /** Where the group header itself points (its first child). */
    parentHref?: string;
  }> = [];
  for (const s of NAV_SECTIONS) {
    for (const e of s.entries) {
      if (isGroup(e)) {
        const parentHref = e.children[0]?.href;
        for (const c of e.children)
          all.push({ href: c.href, labelKey: c.labelKey, parent: e.labelKey, parentHref });
      } else if (e.href !== "/dashboard") {
        all.push({ href: e.href, labelKey: e.labelKey });
      }
    }
  }
  const params = new URLSearchParams(search);
  // Longest matching route wins (so /orders/create beats /orders, and
  // `?group=operations` beats the plain, query-less route it shares a path
  // with).
  const match = all
    .filter((r) => {
      const [path, query = ""] = r.href.split("?");
      if (pathname !== path && !pathname.startsWith(path + "/")) return false;
      if (!query) return true;
      const hrefParams = new URLSearchParams(query);
      for (const [k, v] of hrefParams) if (params.get(k) !== v) return false;
      return true;
    })
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (match) {
    const matchPath = match.href.split("?")[0];
    const deeper = pathname !== matchPath && pathname.startsWith(matchPath + "/");

    if (match.parent && match.parent !== crumbs[crumbs.length - 1]?.labelKey) {
      crumbs.push({ labelKey: match.parent, href: match.parentHref });
    }
    // Linked when we're on a page below it; plain when it IS the current page.
    crumbs.push({ labelKey: match.labelKey, href: deeper ? match.href : undefined });

    if (deeper) {
      const leaf = LEAF_CRUMBS.find(([re]) => re.test(pathname))?.[1];
      if (leaf) crumbs.push({ labelKey: leaf });
    }
  }
  return crumbs;
}
