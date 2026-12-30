/**
 * Human-readable label for a permission — ONE place, used everywhere a
 * permission is shown to an admin: the role Permissions page, a user's
 * Access tab (total-permissions pills and the custom-permission picker).
 *
 * THE KEY NEVER CHANGES. `collections.view` stays `collections.view` in every
 * mutation, filter and log line — it is what the backend and every screen
 * that isn't this one reasons about. This function only decides what a human
 * reads next to it; nothing downstream of a permission id ever looks at the
 * label.
 *
 * `description`, if the record has one, wins outright — an admin who wrote a
 * real sentence for a permission meant it to be read over a guess. Every
 * permission in this deployment currently has none, so the fallback is a
 * mechanical humanisation of `group` + the action half of `key`: known verbs
 * (`view`, `manage`, …) get a real phrase, an unrecognised action still gets
 * Capitalized instead of showing raw `dot.case`.
 */

const ACTION_LABELS: Record<string, string> = {
  view: "View",
  viewPii: "View personal info for",
  manage: "Manage",
  create: "Create",
  delete: "Delete",
  restore: "Restore",
  purge: "Permanently delete",
  flush: "Clear the cache for",
  moderate: "Moderate",
  callcenter: "Handle call-center calls for",
  approve: "Approve",
  publish: "Publish",
  skus: "Manage SKUs for",
  pricing: "Manage pricing for",
  stock: "Manage stock for",
  // Order Purchases (145): "… purchases"
  "purchases.analytics.view": "View the analytics of",
  "purchases.wallet.view": "View the wallet of",
  "suppliers.view": "View the suppliers of",
  "suppliers.manage": "Manage the suppliers of",
  "suppliers.contact": "View supplier phone and email in",
  "prices.manage": "Manage suggested prices in",
  "costs.view": "View buying prices and margin in",
  "orders.view": "View the orders of",
  "orders.create": "Create orders in",
  "orders.edit": "Edit orders in",
  "orders.delete": "Delete orders in",
  "orders.approve": "Approve orders in",
  "orders.receive": "Receive goods in",
  "orders.finish": "Finish orders and add stock in",
  "orders.reset": "Reset orders in",
  "payments.view": "View supplier payments in",
  "payments.manage": "Add supplier payments in",
  "payments.void": "Remove supplier payments in",
};

function capitalize(word: string): string {
  return word ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/** "profile-fees" → "Profile fees". Groups are the permission's own naming,
 *  not free text — dashes are the only separator that ever appears. */
function humanizeGroup(group: string): string {
  return group.split("-").map(capitalize).join(" ");
}

export interface PermissionLike {
  key: string;
  group: string;
  description?: string | null;
}

export function permissionLabel(p: PermissionLike): string {
  if (p.description?.trim()) return p.description;

  const action = p.key.includes(".") ? p.key.slice(p.key.indexOf(".") + 1) : p.key;
  // Full keys are for Order Purchases only: `orders.view` is also a key of its own.
  const verb = (p.group === "purchases" ? ACTION_LABELS[p.key] : undefined) ?? ACTION_LABELS[action] ?? capitalize(action);
  return `${verb} ${humanizeGroup(p.group).toLowerCase()}`;
}
