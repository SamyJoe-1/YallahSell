/**
 * Auto-dispatch decides which fresh orders walk pending → wfd → dip with no
 * human click. Wrong here = goods shipped (and a QS parcel created) that a
 * call-centre agent was supposed to confirm first, so the SHAPE filter is
 * pinned: logistic orders and LOGISTICS-ONLY private-profile drop orders, and
 * nothing else.
 */
import { AutoDispatchService, AUTO_DISPATCH_SHAPES } from './auto-dispatch.service';

function harness(rows: Array<{ id: bigint; merchantId: bigint }>) {
  const findMany = jest.fn().mockResolvedValue(rows);
  const bulkTransition = jest
    .fn()
    .mockImplementation((ids: bigint[], to: string) =>
      Promise.resolve({
        moved: ids.length,
        failed: 0,
        outcomes: ids.map((id) => ({ kind: 'moved', orderId: id.toString(), to })),
      }),
    );
  const svc = new AutoDispatchService(
    { order: { findMany } } as never,
    { bulkTransition } as never,
  );
  return { svc, findMany, bulkTransition };
}

describe('AUTO_DISPATCH_SHAPES', () => {
  it('admits a logistic order', () => {
    expect(AUTO_DISPATCH_SHAPES).toContainEqual({ type: 'logistic' });
  });

  it('admits ONLY a private-profile drop order with the call centre OFF and logistics ON', () => {
    const drop = AUTO_DISPATCH_SHAPES.find((s) => s.type === 'drop_shipping');
    expect(drop).toEqual({
      type: 'drop_shipping',
      dropProfileId: { not: null },
      callCenterOn: false,
      logisticOn: true,
    });
  });

  it('has no arm for an ordinary drop-shipping order or a both-phases profile', () => {
    // Every drop arm must pin callCenterOn:false — otherwise a both-phases
    // profile (which still needs an agent) would be auto-shipped.
    for (const s of AUTO_DISPATCH_SHAPES) {
      if (s.type === 'drop_shipping') {
        expect((s as { callCenterOn?: boolean }).callCenterOn).toBe(false);
      }
    }
    expect(AUTO_DISPATCH_SHAPES.map((s) => s.type).sort()).toEqual([
      'drop_shipping',
      'logistic',
    ]);
  });
});

describe('AutoDispatchService.run', () => {
  it('queries with the shapes, pending only, whitelisted merchants only', async () => {
    const { svc, findMany } = harness([]);
    await svc.run([1n, 2n]);
    const where = findMany.mock.calls[0][0].where;
    expect(where.status).toBe('pending');
    expect(where.OR).toBe(AUTO_DISPATCH_SHAPES);
    expect(where.merchantId.in).toEqual([47n]);
    expect(where.id.in).toEqual([1n, 2n]);
  });

  it('walks matched orders pending → wfd → dip as the merchant, source auto', async () => {
    const { svc, bulkTransition } = harness([{ id: 5n, merchantId: 47n }]);
    await svc.run([5n]);
    expect(bulkTransition).toHaveBeenCalledTimes(2);
    expect(bulkTransition.mock.calls[0].slice(0, 3)).toEqual([[5n], 'wfd', 47n]);
    expect(bulkTransition.mock.calls[0][5]).toBe('auto');
    expect(bulkTransition.mock.calls[1].slice(0, 3)).toEqual([[5n], 'dip', 47n]);
  });

  it('does nothing when no order matches', async () => {
    const { svc, bulkTransition } = harness([]);
    await svc.run([9n]);
    expect(bulkTransition).not.toHaveBeenCalled();
  });
});
