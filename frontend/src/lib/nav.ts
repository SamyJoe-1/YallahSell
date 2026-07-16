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
  children: Array<Pick<NavLeaf, "key" | "labelKey" | "href">>;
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
      { key: "dashboard", labelKey: "nav.dashboard", icon: "home", href: "/dashboard" },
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
    ],
  },
];

/** Bottom (always visible) part of the sidebar — Logout renders separately. */
export const NAV_BOTTOM: NavLeaf[] = [
  {
    key: "perf-logs",
    labelKey: "nav.perfLogs",
    icon: "logs",
    permission: "logs.view",
    href: "/dashboard/perf-logs",
  },
  {
    key: "settings",
    labelKey: "nav.settings",
    icon: "settings",
    permission: "settings.manage",
    href: "/dashboard/settings",
  },
];

/** Filter nav by the user's effective permission set. */
export function visibleSections(permissions: string[]): NavSection[] {
  const has = (p?: string) => !p || permissions.includes(p);
  return NAV_SECTIONS.map((s) => ({
    ...s,
    entries: s.entries.filter((e) => has(e.permission)),
  })).filter((s) => s.entries.length > 0);
}

export function visibleBottom(permissions: string[]): NavLeaf[] {
  const has = (p?: string) => !p || permissions.includes(p);
  return NAV_BOTTOM.filter((e) => has(e.permission));
}

/** Breadcrumb labels for known routes (grows with real pages). */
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
  for (const e of NAV_BOTTOM) all.push({ href: e.href, labelKey: e.labelKey });
  // Longest matching route wins (so /orders/create beats /orders).
  const match = all
    .filter((r) => pathname === r.href || pathname.startsWith(r.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (match) {
    if (match.parent) crumbs.push(match.parent);
    crumbs.push(match.labelKey);
  }
  return crumbs;
}
