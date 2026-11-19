import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AuthzService } from '../authz/authz.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { AppException } from '../common/errors/app.exception';
import {
  allowedTransitions,
  isProductStatus,
  LABELS,
  STAGE_PERMISSION,
  STATUS_STAGE,
  type ProductStatus,
  type Transition,
} from './product-status';

/**
 * Executes product status moves, and is the ONLY place one can happen.
 *
 * The rules live in `product-status.ts` as pure functions; this file applies
 * them to a real row, atomically, and records the move.
 *
 * WHY THE UPDATE IS CONDITIONAL ON THE CURRENT STATUS
 * Two reviewers can open the same product and click at the same moment. A
 * read-then-write would let the second one apply a transition that was legal
 * against the status they SAW and illegal against the status that is now
 * stored — approving a product someone else just rejected. The write is
 * therefore `UPDATE ... WHERE id = ? AND status = ?`; affected_rows = 0 means
 * someone got there first, and that is reported rather than retried, because
 * the correct next move may now be a different one.
 */
@Injectable()
export class ProductStatusService {
  private static readonly logger = new Logger(ProductStatusService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly authz: AuthzService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly storefront: StorefrontPublisherService,
  ) {}

  /** The moves this user may make on this product, right now. */
  async transitionsFor(
    productId: number,
    userId: bigint,
  ): Promise<{ status: ProductStatus; label: string; transitions: Transition[] }> {
    const row = await this.db.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { status: true },
    });
    if (!row) throw AppException.notFound('That product does not exist.');

    const status = row.status as ProductStatus;
    const held = await this.authz.getEffectivePermissions(userId);
    return {
      status,
      label: LABELS[status],
      transitions: allowedTransitions(status, held),
    };
  }

  /**
   * Move a product to `to`, if this user is allowed to make that exact move.
   *
   * The permission check is not "can this user manage products" — it is "does
   * the transition they asked for appear in the set their gates allow from the
   * status the row is ACTUALLY in". Anything else lets a call-center reviewer
   * post a status change for a product sitting at the moderator gate by calling
   * the API directly.
   */
  async transition(
    productId: number,
    to: string,
    userId: bigint,
    note?: string,
  ): Promise<ProductStatus> {
    if (!isProductStatus(to)) {
      throw AppException.validation(`Unknown status "${to}".`);
    }

    const row = await this.db.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true, status: true, titleEn: true },
    });
    if (!row) throw AppException.notFound('That product does not exist.');

    const from = row.status as ProductStatus;
    const held = await this.authz.getEffectivePermissions(userId);
    const legal = allowedTransitions(from, held);

    if (!legal.some((tr) => tr.to === to)) {
      // Distinguish "not your stage" from "not a legal move", because they
      // need different fixes and a single generic message sends the reader
      // looking in the wrong place.
      const owner = STATUS_STAGE[from];
      if (!held.has(STAGE_PERMISSION[owner])) {
        throw AppException.forbidden(
          `This product is at "${LABELS[from]}" — only ${STAGE_PERMISSION[owner]} can act on it.`,
        );
      }
      throw AppException.validation(
        `"${LABELS[from]}" cannot move directly to "${LABELS[to]}".`,
      );
    }

    // `accepted_admin` means APPROVED, not "on the marketplace".
    //
    // This gate used to refuse `→ accepted_admin` for a wholesale-only
    // (Services) product, on the theory that the status itself must be
    // unreachable for anything the storefront should not show. That was the
    // wrong layer: marketplace visibility is `PUBLIC_PRODUCT` in
    // `catalog.service.ts` — `status = accepted_admin` AND `availability =
    // true` AND `deletedAt IS NULL`, all three, spread into every rail, facet,
    // search and the sitemap.
    //
    // NOTE: `isDropshipping` is no longer part of that gate (owner-confirmed).
    // A Services product moved to `accepted_admin` DOES appear on the public
    // marketplace once `availability` is also true — it is a first-class
    // marketplace product now, not a blocked one. The `availability`
    // ("Shown"/"Hidden") toggle, not this status transition, is what an admin
    // uses to keep a freshly-approved product off the storefront if needed.
    //
    // Blocking the status instead left Services products with NO terminal
    // approved state — they could crawl to `admin_approval` and stick — and it
    // contradicted the landing-pages picker, which already requires a
    // wholesale product to be at `accepted_admin` before a Services COD page
    // can be built on it (`landing.service.ts`). The read-layer filter is the
    // one true marketplace gate; this is just "the reviewers said yes".

    // Atomic conditional: legal against the status we verified, and nobody
    // else's move slipped in between.
    const affected = await this.db.$executeRawUnsafe(
      `UPDATE products SET status = ?, updated_at = NOW() WHERE id = ? AND status = ?`,
      to,
      productId,
      from,
    );
    if (affected === 0) {
      throw AppException.conflict(
        'Someone else changed this product’s status a moment ago. Reload to see where it is now.',
      );
    }

    // Visibility just changed, so the storefront's cached documents are stale.
    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      // A product/SKU write also changes what the Stock Management roster,
      // Reports and Insights show (they join product + sku) and what a public
      // landing page renders (price, availability). Those are separate version
      // namespaces, so before this a status/price/availability edit reached the
      // Products table instantly and the other tables only when a TTL expired.
      this.cache.bumpVersion('reports'),
      this.cache.bumpVersion('insights'),
      this.cache.bumpVersion('lp'),
      this.cache.bumpVersion('sellcfg'), // order picker lists active products
    ]);
    // A status change is the single most visible write in the system: it is
    // what puts a product ON or OFF the marketplace. The storefront must hear
    // about it in seconds, not at the end of its own revalidate window.
    this.storefront.publish(['catalog']);

    this.activity.record({
      action: 'product.status_changed',
      entityType: 'product',
      entityId: productId,
      entityLabel: row.titleEn,
      summary: `${row.titleEn}: ${LABELS[from]} → ${LABELS[to]}`,
      actorId: userId,
      // The note matters most on a rejection — it is what tells whoever fixes
      // the product what was actually wrong with it.
      diff: {
        status: [from, to],
        ...(note ? { note: [null, note] as [unknown, unknown] } : {}),
      },
    });

    ProductStatusService.logger.log(
      `product ${productId}: ${from} → ${to} by user ${userId}`,
    );
    return to;
  }

  /**
   * Publish a product straight to `accepted_admin`, for a user holding
   * `products.publish` — a fourth, standalone grant that does not otherwise
   * appear in the gate rules.
   *
   * This does NOT add a parallel bypass path. It reuses `allowedTransitions`'s
   * own rule 4 (holding all three gates collapses straight to `accepted_admin`
   * — see product-status.ts) by unioning the three gate permissions into the
   * held-set for THIS call only. Every consequence of a real 3-gate approval
   * therefore still applies unchanged: the atomic conditional update, the
   * cache bumps, the activity log — the only thing different is where the
   * extra permissions came from.
   *
   * `held` itself (what the user actually has) is never mutated or persisted —
   * the augmentation lives only in the local Set built below.
   */
  async publishDirect(productId: number, actorId: bigint): Promise<ProductStatus> {
    const row = await this.db.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true, status: true, titleEn: true },
    });
    if (!row) throw AppException.notFound('That product does not exist.');

    const from = row.status as ProductStatus;
    const held = await this.authz.getEffectivePermissions(actorId);
    const augmented = new Set(held);
    augmented.add(STAGE_PERMISSION.moderator);
    augmented.add(STAGE_PERMISSION.callcenter);
    augmented.add(STAGE_PERMISSION.admin);

    const legal = allowedTransitions(from, augmented);
    const target = legal.find((tr) => tr.to === 'accepted_admin');
    if (!target) {
      throw AppException.validation(
        `"${LABELS[from]}" cannot be published directly — ` +
          (from === 'accepted_admin'
            ? 'it is already live.'
            : from === 'rejected_moderator' ||
                from === 'rejected_callcenter' ||
                from === 'rejected_admin'
              ? 'it was rejected and needs to be reopened for review first.'
              : 'it cannot reach "Accepted — Live" from its current status.'),
      );
    }

    // No wholesale-only guard here either — see the note in `transition()`.
    // `accepted_admin` is "approved"; a one-click publish of a Services
    // product now DOES put it on the storefront once `availability` is also
    // true, exactly like a drop-shipping product (`isDropshipping` no longer
    // gates marketplace existence — see `transition()`'s note above).

    // Same atomic conditional update as `transition()` — see its docblock for
    // why the write is conditioned on the status we just verified.
    const affected = await this.db.$executeRawUnsafe(
      `UPDATE products SET status = ?, updated_at = NOW() WHERE id = ? AND status = ?`,
      'accepted_admin',
      productId,
      from,
    );
    if (affected === 0) {
      throw AppException.conflict(
        'Someone else changed this product’s status a moment ago. Reload to see where it is now.',
      );
    }

    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      // A product/SKU write also changes what the Stock Management roster,
      // Reports and Insights show (they join product + sku) and what a public
      // landing page renders (price, availability). Those are separate version
      // namespaces, so before this a status/price/availability edit reached the
      // Products table instantly and the other tables only when a TTL expired.
      this.cache.bumpVersion('reports'),
      this.cache.bumpVersion('insights'),
      this.cache.bumpVersion('lp'),
      this.cache.bumpVersion('sellcfg'), // order picker lists active products
    ]);
    // A status change is the single most visible write in the system: it is
    // what puts a product ON or OFF the marketplace. The storefront must hear
    // about it in seconds, not at the end of its own revalidate window.
    this.storefront.publish(['catalog']);

    this.activity.record({
      action: 'product.status_changed',
      entityType: 'product',
      entityId: productId,
      entityLabel: row.titleEn,
      summary: `${row.titleEn}: Published directly (${LABELS[from]} → ${LABELS['accepted_admin']})`,
      actorId,
      diff: {
        status: [from, 'accepted_admin'],
        directPublish: [null, true] as [unknown, unknown],
      },
    });

    ProductStatusService.logger.log(
      `product ${productId}: ${from} → accepted_admin (direct publish) by user ${actorId}`,
    );
    return 'accepted_admin';
  }

  /**
   * Show / hide a product on the storefront LISTINGS.
   *
   * `availability` is the second, softer visibility switch (migration 009 split
   * it from `status`): `status = accepted_admin` is what makes a product
   * eligible for the marketplace at all, and `availability` is whether it then
   * appears in the browse / search / collection listings. A hidden product's
   * own URL still resolves — this is "take it out of the aisles", not "unpublish
   * it". There was no dashboard control for it before this.
   *
   * Same shape as the status writes above: a conditional update so a concurrent
   * toggle can't make the activity log's before-value a lie, then the two cache
   * bumps + storefront publish that any marketplace-visibility change needs.
   */
  async setAvailability(
    productId: number,
    available: boolean,
    actorId: bigint,
  ): Promise<boolean> {
    const row = await this.db.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true, titleEn: true, availability: true },
    });
    if (!row) throw AppException.notFound('That product does not exist.');
    // Idempotent: the box was already in the state it was clicked into. No
    // write, no cache churn, no log line.
    if (row.availability === available) return available;

    const affected = await this.db.product.updateMany({
      where: { id: productId, deletedAt: null, availability: row.availability },
      data: { availability: available },
    });
    if (affected.count === 0) {
      throw AppException.conflict(
        'Someone else changed this product’s visibility a moment ago. Reload to see where it is now.',
      );
    }

    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      // A product/SKU write also changes what the Stock Management roster,
      // Reports and Insights show (they join product + sku) and what a public
      // landing page renders (price, availability). Those are separate version
      // namespaces, so before this a status/price/availability edit reached the
      // Products table instantly and the other tables only when a TTL expired.
      this.cache.bumpVersion('reports'),
      this.cache.bumpVersion('insights'),
      this.cache.bumpVersion('lp'),
      this.cache.bumpVersion('sellcfg'), // order picker lists active products
    ]);
    // Both cache tiers, always (§5.1): the Redis bump alone leaves the
    // storefront serving the pre-toggle listing until its own window elapses.
    this.storefront.publish(['catalog']);

    this.activity.record({
      action: 'product.availability_changed',
      entityType: 'product',
      entityId: productId,
      entityLabel: row.titleEn,
      summary: `${row.titleEn}: ${available ? 'shown on' : 'hidden from'} the storefront listings`,
      actorId,
      diff: { availability: [row.availability, available] },
    });

    ProductStatusService.logger.log(
      `product ${productId}: availability ${row.availability} → ${available} by user ${actorId}`,
    );
    return available;
  }
}
