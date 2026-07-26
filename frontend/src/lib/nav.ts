import type { IconName } from "@/components/shell/icons";
import type { MessageKey } from "@/lib/i18n";

/**
 * Sidebar navigation config — one template for admin & merchant; visibility
 * is permission-driven (RBAC keys from the API), so each role simply sees a
 * different subset. Badge counts arrive via the shell's `badges` map (static
 * demo values today; wired to realtime unread counters later).
 */

export interface NavLeaf {
  key: string;
  labelKey: MessageKey;
  icon: IconName;
  href: string;
  /** Required permission — omit for always-visible. */
  permission?: string;
  /** Key into the shell badges map (red counter). */
  badgeKey?: string;
}

export interface NavGroup {
  key: string;
  labelKey: MessageKey;
  icon: IconName;
  permission?: string;
  badgeKey?: string;
  /** Hitting the group header opens children[0] AND expands the group. */
  children: Array<Pick<NavLeaf, "key" | "labelKey" | "href" | "permission">>;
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

/** Top (scrollable) part of the sidebar. */
export const NAV_SECTIONS: NavSection[] = [
  {
    key: "store",
    labelKey: "nav.store",
    entries: [
      // Get Started is the post-login home: a single page, so a leaf.
      { key: "get-started", labelKey: "nav.getStarted", icon: "rocket", href: "/dashboard/get-started" },
      {
        // The Dashboard toggler holds the six service pages the Get Started
        // cards link to. They are reachable from the sidebar as well as from
        // the cards, so a seller who has already picked a direction doesn't
        // have to walk back through Get Started to reopen one.
        key: "dashboard",
        labelKey: "nav.dashboard",
        icon: "home",
        children: [
          { key: "svc-dropshipping", labelKey: "nav.svcDropshipping", href: "/dashboard/drop-shipping" },
          { key: "svc-sourcing", labelKey: "nav.svcSourcing", href: "/dashboard/sourcing" },
          { key: "svc-warehousing", labelKey: "nav.svcWarehousing", href: "/dashboard/warehousing" },
          { key: "svc-logistics", labelKey: "nav.svcLogistics", href: "/dashboard/logistics" },
          { key: "svc-call-center", labelKey: "nav.svcCallCenter", href: "/dashboard/call-center" },
          { key: "svc-b2b-sales", labelKey: "nav.svcB2bSales", href: "/dashboard/b2b-sales" },
        ],
      },
      {
        key: "orders",
        labelKey: "nav.orders",
        icon: "orders",
        permission: "orders.view",
        badgeKey: "orders",
        children: [
          { key: "orders-all", labelKey: "nav.allOrders", href: "/dashboard/orders" },
          { key: "orders-create", labelKey: "nav.createOrder", href: "/dashboard/orders/create" },
        ],
      },
      {
        key: "products",
        labelKey: "nav.products",
        icon: "products",
        permission: "products.view",
        badgeKey: "products",
        children: [
          { key: "products-all", labelKey: "nav.allProducts", href: "/dashboard/products" },
          {
            key: "products-create",
            labelKey: "nav.createProduct",
            href: "/dashboard/products/create",
          },
        ],
      },
      {
        key: "customers",
        labelKey: "nav.customers",
        icon: "customers",
        permission: "orders.view",
        badgeKey: "customers",
        href: "/dashboard/customers",
      },
      {
        key: "leads",
        labelKey: "nav.leads",
        icon: "leads",
        permission: "leads.view",
        href: "/dashboard/leads",
      },
      {
        key: "cold-sales",
        labelKey: "nav.coldSales",
        icon: "coldSales",
        permission: "leads.view",
        href: "/dashboard/cold-sales",
      },
    ],
  },
  {
    key: "insights",
    labelKey: "nav.insights",
    entries: [
      {
        key: "analytics",
        labelKey: "nav.analytics",
        icon: "analytics",
        permission: "dashboard.view",
        href: "/dashboard/analytics",
      },
      {
        key: "marketers",
        labelKey: "nav.marketers",
        icon: "marketers",
        permission: "users.view",
        href: "/dashboard/marketers",
      },
      {
        key: "wallet",
        labelKey: "nav.wallet",
        icon: "wallet",
        permission: "wallet.view",
        href: "/dashboard/wallet",
      },
    ],
  },
  {
    key: "platform",
    labelKey: "nav.platform",
    entries: [
      {
        key: "delivery",
        labelKey: "nav.delivery",
        icon: "delivery",
        permission: "users.manage",
        href: "/dashboard/delivery",
      },
      {
        key: "warehouses",
        labelKey: "nav.warehouses",
        icon: "warehouses",
        permission: "users.manage",
        href: "/dashboard/warehouses",
      },
      {
        key: "integrations",
        labelKey: "nav.integrations",
        icon: "integrations",
        permission: "settings.manage",
        href: "/dashboard/integrations",
      },
      {
        key: "users",
        labelKey: "nav.users",
        icon: "users",
        permission: "users.view",
        href: "/dashboard/users",
      },
      {
        key: "roles",
        labelKey: "nav.roles",
        icon: "roles",
        permission: "roles.view",
        href: "/dashboard/roles",
      },
      {
        // Last entry of the sidebar: collapsible "Settings" toggler holding the
        // former bottom-bar pages (that slot is now the contact widget).
        key: "settings",
        labelKey: "nav.settings",
        icon: "settings",
        children: [
          {
            key: "settings-general",
            labelKey: "nav.settings",
            href: "/dashboard/settings",
            permission: "settings.manage",
          },
          {
            key: "app-logs",
            labelKey: "nav.appLogs",
            href: "/dashboard/logs",
            permission: "logs.view",
          },
          {
            key: "perf-logs",
            labelKey: "nav.perfLogs",
            href: "/dashboard/perf-logs",
            permission: "logs.view",
          },
          {
            key: "cache",
            labelKey: "nav.cache",
            href: "/dashboard/cache",
            permission: "cache.flush",
          },
        ],
      },
    ],
  },
];

/**
 * Filter nav by the user's effective permission set. Groups are filtered at the
 * child level too, and a group whose children are all denied disappears — so a
 * toggler never opens onto a 403.
 */
export function visibleSections(permissions: string[]): NavSection[] {
  const has = (p?: string) => !p || permissions.includes(p);
  return NAV_SECTIONS.map((s) => ({
    ...s,
    entries: s.entries
      .filter((e) => has(e.permission))
      .map((e) => (isGroup(e) ? { ...e, children: e.children.filter((c) => has(c.permission)) } : e))
      .filter((e) => !isGroup(e) || e.children.length > 0),
  })).filter((s) => s.entries.length > 0);
}

/**
 * Breadcrumb labels for known routes (grows with real pages).
 *
 * The root crumb is "Dashboard", and one of the GROUPS is now also called
 * Dashboard (it holds the six service pages). On `/dashboard/drop-shipping`
 * that produced ["nav.dashboard", "nav.dashboard", "nav.svcDropshipping"] —
 * rendered as "Dashboard › Dashboard › Dropshipping", and React reported the
 * duplicate key it caused. The parent crumb is therefore skipped when it would
 * simply repeat the crumb before it.
 */
export function breadcrumbFor(pathname: string): MessageKey[] {
  const crumbs: MessageKey[] = ["nav.dashboard"];
  const all: Array<{ href: string; labelKey: MessageKey; parent?: MessageKey }> = [];
  for (const s of NAV_SECTIONS) {
    for (const e of s.entries) {
      if (isGroup(e)) {
        for (const c of e.children) all.push({ href: c.href, labelKey: c.labelKey, parent: e.labelKey });
      } else if (e.href !== "/dashboard") {
        all.push({ href: e.href, labelKey: e.labelKey });
      }
    }
  }
  // Longest matching route wins (so /orders/create beats /orders).
  const match = all
    .filter((r) => pathname === r.href || pathname.startsWith(r.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (match) {
    if (match.parent && match.parent !== crumbs[crumbs.length - 1]) crumbs.push(match.parent);
    crumbs.push(match.labelKey);
  }
  return crumbs;
}
