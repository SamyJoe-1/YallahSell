import { ProductStatusService } from './product-status.service';
import { AppException } from '../common/errors/app.exception';

/**
 * Focused unit tests for `publishDirect` — the one new behaviour this file
 * adds. `transition()` and the pure rules in `product-status.ts` are
 * unchanged and are exercised indirectly (this method is built entirely out
 * of `allowedTransitions`), so the assertions here concentrate on:
 *
 *  1. The augmented-permission collapse actually reaches `accepted_admin`
 *     even when the caller holds none of the three gates directly.
 *  2. The real `held` set is never mutated (no cross-request leakage of the
 *     temporary union).
 *  3. Every guard `transition()` has is preserved: the atomic conditional
 *     UPDATE / lost-update race, and statuses that cannot reach
 *     `accepted_admin` at all (already live, or rejected).
 *  4. A wholesale-only (Services) product is NOT blocked here — `accepted_admin`
 *     means "approved", and marketplace visibility is the read layer's job
 *     (`PUBLIC_PRODUCT` = `status` AND `availability`; `isDropshipping` is no
 *     longer part of that gate — owner-confirmed). See the note in
 *     `product-status.service.ts`.
 */
describe('ProductStatusService.publishDirect', () => {
  function makeService(overrides: {
    product?: Partial<{
      id: number;
      status: string;
      titleEn: string;
    }> | null;
    heldPermissions?: Set<string>;
    executeRawResult?: number;
  }) {
    const product = overrides.product ?? {
      id: 1,
      status: 'moderator_approval',
      titleEn: 'Wireless Headphones',
    };

    const findFirst = jest.fn().mockResolvedValue(product);
    const executeRawUnsafe = jest
      .fn()
      .mockResolvedValue(overrides.executeRawResult ?? 1);

    const db = {
      product: { findFirst },
      $executeRawUnsafe: executeRawUnsafe,
    } as unknown as ConstructorParameters<typeof ProductStatusService>[0];

    const heldPermissions = overrides.heldPermissions ?? new Set<string>();
    const getEffectivePermissions = jest.fn().mockResolvedValue(heldPermissions);
    const authz = {
      getEffectivePermissions,
    } as unknown as ConstructorParameters<typeof ProductStatusService>[1];

    const bumpVersion = jest.fn().mockResolvedValue(undefined);
    const cache = { bumpVersion } as unknown as ConstructorParameters<
      typeof ProductStatusService
    >[2];

    const record = jest.fn();
    const activity = { record } as unknown as ConstructorParameters<
      typeof ProductStatusService
    >[3];

    // Fire-and-forget storefront publish: asserted on so a future change that
    // drops it from a status transition fails here rather than silently
    // leaving the marketplace showing an unpublished product.
    const publish = jest.fn();
    const storefront = { publish } as unknown as ConstructorParameters<
      typeof ProductStatusService
    >[4];

    const service = new ProductStatusService(db, authz, cache, activity, storefront);
    return {
      service,
      findFirst,
      executeRawUnsafe,
      heldPermissions,
      bumpVersion,
      record,
      publish,
    };
  }

  it('publishes a pending product straight to accepted_admin even holding zero gates', async () => {
    const { service, executeRawUnsafe, heldPermissions, bumpVersion, record, publish } =
      makeService({
        heldPermissions: new Set(['products.publish']),
      });

    const result = await service.publishDirect(1, 42n);

    expect(result).toBe('accepted_admin');
    expect(executeRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE products SET status'),
      'accepted_admin',
      1,
      'moderator_approval',
    );
    // The temporary union used to reach the collapse must never leak into the
    // caller's real held-permission set.
    expect(heldPermissions.has('products.moderate')).toBe(false);
    expect(heldPermissions.has('products.callcenter')).toBe(false);
    expect(heldPermissions.has('products.approve')).toBe(false);

    expect(bumpVersion).toHaveBeenCalledWith('catalog');
    expect(bumpVersion).toHaveBeenCalledWith('admincount');

    // Both cache tiers, not just ours. Bumping the Redis namespace alone left
    // the Next.js storefront serving its own cached copy of the product list
    // until its revalidate window elapsed — a product could be published here
    // and still be missing from the marketplace a minute later.
    expect(publish).toHaveBeenCalledWith(['catalog']);

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'product.status_changed',
        entityId: 1,
        diff: expect.objectContaining({
          status: ['moderator_approval', 'accepted_admin'],
          directPublish: [null, true],
        }),
      }),
    );
  });

  it('throws when the product is already accepted_admin', async () => {
    const { service } = makeService({
      product: {
        id: 1,
        status: 'accepted_admin',
        titleEn: 'Already Live',
      },
    });

    await expect(service.publishDirect(1, 42n)).rejects.toBeInstanceOf(AppException);
  });

  it('throws when the product is rejected and needs reopening first', async () => {
    const { service } = makeService({
      product: {
        id: 1,
        status: 'rejected_moderator',
        titleEn: 'Needs Reopening',
      },
    });

    await expect(service.publishDirect(1, 42n)).rejects.toBeInstanceOf(AppException);
  });

  it('publishes a wholesale-only (Services) product — `accepted_admin` is "approved", not "on the marketplace"', async () => {
    // The old blacklist refused this transition for a non-dropshipping
    // product. That was the wrong layer: whether this product ends up VISIBLE
    // is `PUBLIC_PRODUCT` in catalog.service.ts's job (`status` AND
    // `availability`, not `isDropshipping` any more) — blocking the status
    // itself left it with no terminal approved state at all.
    const { service, executeRawUnsafe } = makeService({
      product: {
        id: 1,
        status: 'moderator_approval',
        titleEn: 'Merchant Services Widget',
      },
      heldPermissions: new Set(['products.publish']),
    });

    await expect(service.publishDirect(1, 42n)).resolves.toBe('accepted_admin');
    expect(executeRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE products SET status'),
      'accepted_admin',
      1,
      'moderator_approval',
    );
  });

  it('reports a conflict when the row moved between the read and the conditional update', async () => {
    const { service } = makeService({
      executeRawResult: 0,
    });

    await expect(service.publishDirect(1, 42n)).rejects.toBeInstanceOf(AppException);
  });
});
