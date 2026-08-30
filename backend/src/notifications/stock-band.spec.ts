import { StockBandService } from './stock-band.service';

/**
 * The anti-spam invariant, pinned.
 *
 * Every bug this file guards against is SILENT. A band boundary off by one, or
 * an inverted severity comparison, produces code that runs perfectly and either
 * never alerts or alerts on every restock — and nobody finds out until somebody
 * asks why the warehouse was not told a SKU hit zero three weeks ago.
 */
describe('StockBandService.bandOf — the boundaries', () => {
  it('maps 0 to out', () => {
    expect(StockBandService.bandOf(0)).toBe('out');
  });

  it('maps 1..15 to critical, inclusive at both ends', () => {
    expect(StockBandService.bandOf(1)).toBe('critical');
    expect(StockBandService.bandOf(15)).toBe('critical');
  });

  it('maps 16..30 to low, inclusive at both ends', () => {
    expect(StockBandService.bandOf(16)).toBe('low');
    expect(StockBandService.bandOf(30)).toBe('low');
  });

  it('maps 31 and above to ok', () => {
    expect(StockBandService.bandOf(31)).toBe('ok');
    expect(StockBandService.bandOf(4_000)).toBe('ok');
  });

  it('treats a negative reading as out rather than throwing', () => {
    // The conditional decrement makes negative stock unstorable, so this is
    // defence against a manual SQL fix, not an expected input. It must still
    // land in a real band — an unhandled value here would mean no alert at all
    // for the one state that most needs one.
    expect(StockBandService.bandOf(-5)).toBe('out');
  });
});

/**
 * A fake transaction. `apply` issues exactly two kinds of statement — the SELECT
 * that reads the SKUs and the UPDATE that writes the band — so the double is
 * this small.
 */
function fakeTx(rows: unknown[]) {
  const updates: Array<{ band: string; id: bigint }> = [];
  return {
    updates,
    tx: {
      $queryRawUnsafe: jest.fn().mockResolvedValue(rows),
      $executeRawUnsafe: jest.fn((sql: string, band: string, id: bigint) => {
        updates.push({ band, id });
        return Promise.resolve(1);
      }),
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    },
  };
}

/** What `stage` is called with — the half of NotificationInput asserted below. */
interface StagedCall {
  type: string;
  audienceOwnerId: bigint | null;
  entityId: bigint;
}

function makeService() {
  // Typed rather than a bare `jest.fn()`: the assertions read
  // `stage.mock.calls[0][1].type`, and on an untyped mock that is an `any`
  // access — which silently passes even if the argument shape changes.
  const stage = jest.fn<Promise<unknown>, [unknown, StagedCall]>((_tx, input) =>
    Promise.resolve({ type: input.type }),
  );
  const service = new StockBandService({} as never, { stage } as never);
  return { service, stage };
}

const sku = (over: Partial<Record<string, unknown>> = {}) => ({
  id: 7n,
  code: 'SA-WH-001',
  stock: 10,
  stock_band: 'low',
  merchant_key: 0n,
  product_id: 42,
  ...over,
});

describe('StockBandService.apply — when it fires and when it stays quiet', () => {
  it('fires ONCE on a downward crossing', async () => {
    const { service, stage } = makeService();
    const { tx, updates } = fakeTx([sku({ stock: 15, stock_band: 'low' })]);

    const staged = await service.apply(tx as never, [7n], null);

    expect(stage).toHaveBeenCalledTimes(1);
    expect(stage.mock.calls[0][1].type).toBe('sku.stock_critical');
    expect(updates).toEqual([{ band: 'critical', id: 7n }]);
    expect(staged).toHaveLength(1);
  });

  it('stays SILENT while the stock moves inside one band', async () => {
    // 30 -> 22 is the case that makes a naive `stock <= 30` check unusable:
    // every order in that range would fire.
    const { service, stage } = makeService();
    const { tx, updates } = fakeTx([sku({ stock: 22, stock_band: 'low' })]);

    const staged = await service.apply(tx as never, [7n], null);

    expect(stage).not.toHaveBeenCalled();
    expect(updates).toEqual([]);
    expect(staged).toEqual([]);
  });

  it('writes the band but does NOT notify when stock climbs back up', async () => {
    // The re-arm. Silent to the user, but the WRITE is mandatory: without it a
    // restocked SKU stays marked `out` and never alerts again.
    const { service, stage } = makeService();
    const { tx, updates } = fakeTx([sku({ stock: 400, stock_band: 'out' })]);

    const staged = await service.apply(tx as never, [7n], null);

    expect(stage).not.toHaveBeenCalled();
    expect(updates).toEqual([{ band: 'ok', id: 7n }]);
    expect(staged).toEqual([]);
  });

  it('fires again after a restock has re-armed it', async () => {
    const { service, stage } = makeService();
    // The row now reads `ok` because the restock above wrote it.
    const { tx } = fakeTx([sku({ stock: 12, stock_band: 'ok' })]);

    await service.apply(tx as never, [7n], null);

    expect(stage).toHaveBeenCalledTimes(1);
    expect(stage.mock.calls[0][1].type).toBe('sku.stock_critical');
  });

  it('sends a PLATFORM sku alert to the permission audience, unscoped', async () => {
    const { service, stage } = makeService();
    const { tx } = fakeTx([
      sku({ stock: 0, stock_band: 'critical', merchant_key: 0n }),
    ]);

    await service.apply(tx as never, [7n], null);

    expect(stage.mock.calls[0][1].type).toBe('sku.stock_out');
    // null ⇒ every holder of products.stock. Our stock, our problem.
    expect(stage.mock.calls[0][1].audienceOwnerId).toBeNull();
  });

  it('scopes a WHOLESALE sku alert to its owning merchant', async () => {
    // The whole reason `ownerScoped` exists: without this, every platform stock
    // manager receives one alert per merchant per SKU.
    const { service, stage } = makeService();
    const { tx } = fakeTx([
      sku({ stock: 0, stock_band: 'low', merchant_key: 501n }),
    ]);

    await service.apply(tx as never, [7n], null);

    expect(stage.mock.calls[0][1].audienceOwnerId).toBe(501n);
  });

  it('handles a multi-line order in ONE pass, alerting only the SKUs that moved', async () => {
    const { service } = makeService();
    const { tx, updates } = fakeTx([
      sku({ id: 1n, stock: 15, stock_band: 'low' }), // crossed
      sku({ id: 2n, stock: 25, stock_band: 'low' }), // did not
      sku({ id: 3n, stock: 0, stock_band: 'critical' }), // crossed
    ]);

    const staged = await service.apply(tx as never, [1n, 2n, 3n], null);

    expect(staged).toHaveLength(2);
    expect(updates.map((u) => u.id)).toEqual([1n, 3n]);
    // One SELECT for the whole order, not one per line.
    expect(tx.$queryRawUnsafe).toHaveBeenCalledTimes(1);
  });

  it('does nothing at all for an empty sku list', async () => {
    const { service, stage } = makeService();
    const { tx } = fakeTx([]);

    expect(await service.apply(tx as never, [], null)).toEqual([]);
    expect(tx.$queryRawUnsafe).not.toHaveBeenCalled();
    expect(stage).not.toHaveBeenCalled();
  });
});
