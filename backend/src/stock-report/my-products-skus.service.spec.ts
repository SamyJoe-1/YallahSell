import { MyProductsSkusService } from './my-products-skus.service';

/**
 * 059/B — the sync job's two invariants:
 *   1. A missing/absent lock skips the run rather than double-scanning.
 *   2. The cursor advances to the snapshot `maxId`, so the NEXT run starts
 *      exactly where this one left off — never re-scanning the whole ledger,
 *      never skipping a row written mid-run (it lands on the next pass).
 *
 * `uq_mps_merchant_sku_product` (the actual double-insert guard) is a DB
 * constraint and out of reach for a unit test; this file pins the
 * application-level half of the concurrency story instead.
 */
describe('MyProductsSkusService.runSync', () => {
  function makeCache(opts: { lockFree?: boolean; cursor?: string | null } = {}) {
    const { lockFree = true, cursor = null } = opts;
    return {
      setNx: jest.fn().mockResolvedValue(lockFree),
      get: jest.fn().mockResolvedValue(cursor),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
      bumpVersion: jest.fn().mockResolvedValue(undefined),
    };
  }

  function makeDb(maxId: bigint | null, executeResult = 3) {
    return {
      $queryRaw: jest.fn().mockResolvedValue([{ maxId }]),
      $executeRaw: jest.fn().mockResolvedValue(executeResult),
    };
  }

  it('skips the run when the lock is already held (another replica)', async () => {
    const cache = makeCache({ lockFree: false });
    const db = makeDb(100n);
    const svc = new MyProductsSkusService(db as never, cache as never);

    const result = await svc.runSync();

    expect(result).toBeNull();
    expect(db.$executeRaw).not.toHaveBeenCalled();
  });

  it('advances the cursor to the snapshot maxId and releases the lock', async () => {
    const cache = makeCache({ lockFree: true, cursor: '10' });
    const db = makeDb(55n, 7);
    const svc = new MyProductsSkusService(db as never, cache as never);

    const result = await svc.runSync();

    expect(result).toEqual({ inserted: 7, upperBound: '55' });
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
    expect(cache.set).toHaveBeenCalledWith(
      'mps:cursor',
      '55',
      expect.any(Number),
    );
    // Lock always released, success or not.
    expect(cache.del).toHaveBeenCalledWith('mps:sync:lock');
    // New rows change what merchants see in Stock Management → refresh it.
    expect(cache.bumpVersion).toHaveBeenCalledWith('reports');
  });

  it('does not refresh Stock Management when the sync inserted nothing', async () => {
    const cache = makeCache({ lockFree: true, cursor: '10' });
    const db = makeDb(55n, 0);
    const svc = new MyProductsSkusService(db as never, cache as never);

    await svc.runSync();

    expect(cache.bumpVersion).not.toHaveBeenCalled();
  });

  it('does nothing when the ledger has not moved past the cursor', async () => {
    const cache = makeCache({ lockFree: true, cursor: '100' });
    const db = makeDb(100n);
    const svc = new MyProductsSkusService(db as never, cache as never);

    const result = await svc.runSync();

    expect(result).toEqual({ inserted: 0, upperBound: '100' });
    expect(db.$executeRaw).not.toHaveBeenCalled();
  });

  it('degrades to a no-op (not a crash) when Redis is unavailable', async () => {
    const cache = {
      setNx: jest.fn().mockRejectedValue(new Error('Redis unavailable')),
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
    };
    const db = makeDb(100n);
    const svc = new MyProductsSkusService(db as never, cache as never);

    const result = await svc.runSync();

    expect(result).toBeNull();
    expect(db.$executeRaw).not.toHaveBeenCalled();
  });
});
