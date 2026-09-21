/**
 * The product approval workflow: three gates, three permissions.
 *
 *   Moderator Approval ──approve──► Call Center Approval ──approve──► Admin
 *        │                                │                       Approval
 *      reject                           reject                        │
 *        ▼                                ▼                       approve
 *   Rejected Moderator              Rejected Call Center               ▼
 *        │                                │                    Accepted Admin
 *      undo ▲────────────────────────undo ▲
 *
 * THE RULES, exactly as specified:
 *
 *   1. You may only act on a product SITTING IN YOUR OWN STAGE. A call-center
 *      reviewer cannot touch a product in Moderator Approval.
 *   2. Approving moves it to the NEXT stage — out of your scope. You lose
 *      access to it, deliberately.
 *   3. Your OWN rejection stays in your scope, so a mis-click is reversible:
 *      Rejected Call Center is still call-centre territory.
 *   4. Holding two gates COLLAPSES them. Someone with both moderator and
 *      call-centre permissions can move a product at Moderator Approval
 *      straight to Admin Approval, because they would be approving both gates
 *      themselves. Making them click twice would record a review that did not
 *      independently happen.
 *
 * `accepted_admin` is the ONLY status eligible for the public marketplace, but
 * it is not sufficient on its own: `availability` (the "Shown"/"Hidden"
 * storefront toggle, owner-confirmed) is the other mandatory half of the
 * visibility gate — see `publicProductSql` / `CatalogService.PUBLIC_PRODUCT`.
 * An `accepted_admin` product with `availability = false` is approved but not
 * publicly visible.
 */

import { Prisma } from '../prisma/catalog/generated';

export const PRODUCT_STATUSES = [
  'moderator_approval',
  'rejected_moderator',
  'callcenter_approval',
  'rejected_callcenter',
  'admin_approval',
  'rejected_admin',
  'accepted_admin',
] as const;

export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/** The three gates. Order is the pipeline order and is load-bearing. */
export const STAGES = ['moderator', 'callcenter', 'admin'] as const;
export type Stage = (typeof STAGES)[number];

/** Which gate owns each status — i.e. who is allowed to act on it. */
export const STATUS_STAGE: Record<ProductStatus, Stage> = {
  moderator_approval: 'moderator',
  rejected_moderator: 'moderator',
  callcenter_approval: 'callcenter',
  rejected_callcenter: 'callcenter',
  admin_approval: 'admin',
  rejected_admin: 'admin',
  // Rule 3 applied to the last gate: an approved product stays in admin scope,
  // so an admin can pull it back down. Nobody else can touch it.
  accepted_admin: 'admin',
};

export const STAGE_PERMISSION: Record<Stage, string> = {
  moderator: 'products.moderate',
  callcenter: 'products.callcenter',
  admin: 'products.approve',
};

/** The pending state each gate reviews. */
const STAGE_PENDING: Record<Stage, ProductStatus> = {
  moderator: 'moderator_approval',
  callcenter: 'callcenter_approval',
  admin: 'admin_approval',
};

/** The rejection each gate can issue. */
const STAGE_REJECTED: Record<Stage, ProductStatus> = {
  moderator: 'rejected_moderator',
  callcenter: 'rejected_callcenter',
  admin: 'rejected_admin',
};

export interface Transition {
  to: ProductStatus;
  /** Rendered on the button. */
  label: string;
  kind: 'approve' | 'reject' | 'undo';
}

/**
 * Every move `from` allows, given the gates this user actually holds.
 *
 * Returning the LIST rather than answering "may I do X?" one call at a time is
 * what lets the UI render exactly the buttons that will work. A screen that
 * offers an action the server then refuses is the same bug as no check at all,
 * just later.
 */
export function allowedTransitions(
  from: ProductStatus,
  held: Set<string>,
): Transition[] {
  const owner = STATUS_STAGE[from];

  // Rule 1. Not your stage, not your product — regardless of what else you hold.
  if (!held.has(STAGE_PERMISSION[owner])) return [];

  const out: Transition[] = [];

  // Undo a rejection issued by this gate (rule 3).
  if (from === STAGE_REJECTED[owner]) {
    out.push({
      to: STAGE_PENDING[owner],
      label: 'Reopen for review',
      kind: 'undo',
    });
    return out;
  }

  // An already-approved product: the admin gate may pull it back down.
  if (from === 'accepted_admin') {
    out.push({ to: 'admin_approval', label: 'Return to review', kind: 'undo' });
    out.push({ to: 'rejected_admin', label: 'Reject', kind: 'reject' });
    return out;
  }

  // Pending at this gate: reject, or approve forward.
  out.push({ to: STAGE_REJECTED[owner], label: 'Reject', kind: 'reject' });

  const idx = STAGES.indexOf(owner);

  // Rule 4 — the collapse. Walk forward through consecutive gates the user also
  // holds; each one they hold is a gate they would approve themselves, so the
  // furthest reachable stage is offered directly. The intermediate stops are
  // offered too, because "approve my gate only" stays a legitimate choice when
  // a second reviewer is wanted.
  for (let i = idx + 1; i < STAGES.length; i++) {
    const next = STAGES[i];
    out.push({
      to: STAGE_PENDING[next],
      label: `Approve → ${LABELS[STAGE_PENDING[next]]}`,
      kind: 'approve',
    });
    // Stop as soon as we reach a gate this user does NOT hold: they cannot
    // approve past it on someone else's behalf.
    if (!held.has(STAGE_PERMISSION[next])) return out;
  }

  // Held every remaining gate, so final approval is reachable in one move.
  out.push({ to: 'accepted_admin', label: 'Approve → Live', kind: 'approve' });
  return out;
}

/** Human labels, shared by the API and the dashboard. */
export const LABELS: Record<ProductStatus, string> = {
  moderator_approval: 'Moderator Approval',
  rejected_moderator: 'Rejected — Moderator',
  callcenter_approval: 'Call Center Approval',
  rejected_callcenter: 'Rejected — Call Center',
  admin_approval: 'Admin Approval',
  rejected_admin: 'Rejected — Admin',
  accepted_admin: 'Accepted — Live',
};

/** The one status the public marketplace shows. */
export const PUBLIC_STATUS: ProductStatus = 'accepted_admin';

export function isProductStatus(v: string): v is ProductStatus {
  return (PRODUCT_STATUSES as readonly string[]).includes(v);
}

/**
 * The marketplace gate as a SQL fragment, for the queries Prisma's `where`
 * cannot express (FULLTEXT search, the count rollups).
 *
 * IT EXISTS BECAUSE THE GATE WAS MISSED TWICE. Every Prisma-built read on the
 * storefront pushes `{ status: PUBLIC_STATUS }` through one choke point
 * (`CatalogService.buildWhere`), but the raw-SQL paths were written against
 * `availability = 1` — the pre-009 meaning of "visible" — and so kept showing
 * drafts and rejected products in the search dropdown and counting them in
 * every category/country/collection badge. One exported fragment means the
 * next raw query cannot re-invent a weaker rule.
 *
 * Three predicates, matching `catalog.product.service.build()` exactly:
 *   • status  — only `accepted_admin` is public.
 *   • deleted_at — archived products leave the catalog entirely.
 *   • availability — the "Shown"/"Hidden" storefront toggle (owner-confirmed).
 *     This REPLACES `is_dropshipping` as the second half of the gate:
 *     `is_dropshipping` is now a pure fulfillment-type filter dimension
 *     (in-house vs services), not something that hides a product's existence.
 *     A Services/wholesale product that is accepted + shown is a marketplace
 *     product, exactly like a drop-shipping one.
 */
export function publicProductSql(alias?: string): Prisma.Sql {
  const p = Prisma.raw(alias ? `${alias}.` : '');
  return Prisma.sql`${p}status = ${PUBLIC_STATUS}
    AND ${p}deleted_at IS NULL
    AND ${p}availability = 1`;
}
