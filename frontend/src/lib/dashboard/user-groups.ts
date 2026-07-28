import type { MessageKey } from "@/lib/i18n";

/**
 * The sidebar's per-department Users entries.
 *
 * WHY `?group=<slug>` AND NOT `?role=<id>`
 * ----------------------------------------
 * Role ids are autoincrement and differ between environments, so `?role=7` is
 * "Finance" on one machine and "Warehouse" on another — and a bookmarked or
 * shared link silently shows the wrong department. A slug is stable, readable
 * in the URL, and survives a re-seed.
 *
 * It also lets ONE entry cover SEVERAL roles: "Operations" is every operational
 * role, which is exactly what the sidebar is meant to express and what a single
 * role id cannot.
 *
 * The list is static on purpose — these are navigation decisions, not data. A
 * new role appears in the Roles page and in the Users filter immediately; it
 * joins a sidebar department only when someone decides it belongs there.
 */
export interface UserGroup {
  slug: string;
  titleKey: MessageKey;
  navLabelKey: MessageKey;
  /** Role KEYS (Role.key), matched server-side against user_roles. */
  roleKeys: string[];
}

export const USER_GROUPS: UserGroup[] = [
  {
    slug: "merchants",
    titleKey: "page.merchants",
    navLabelKey: "nav.merchants",
    roleKeys: ["seller", "merchant"],
  },
  {
    slug: "operations",
    titleKey: "page.operations",
    navLabelKey: "nav.operations",
    roleKeys: ["operations", "call-center", "warehouse", "logistics"],
  },
  {
    slug: "finance",
    titleKey: "page.finance",
    navLabelKey: "nav.finance",
    roleKeys: ["finance", "accountant"],
  },
];

export function groupFor(slug: string | null | undefined): UserGroup | undefined {
  if (!slug) return undefined;
  return USER_GROUPS.find((g) => g.slug === slug);
}
