import { Prisma } from '../prisma/catalog/generated';
import { WalletHoldService } from './wallet-hold.service';

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);

/**
 * A 100.00 USD wallet shown as 375.00 SAR. `locked` = the balance under the lock,
 * `seen` = the one read just before it.
 */
function world(
  locked: string | null = '100.00',
  src = '375.00',
  seen = locked ?? '0',
) {
  let saved: Record<string, unknown> | null = null;
  const order: string[] = [];
  const tx = {
    $queryRaw: jest.fn(() => {
      order.push('lock');
      return Promise.resolve(
        locked === null ? [] : [{ withdrawn_base: locked }],
      );
    }),
    walletHold: {
      findUnique: () => Promise.resolve(saved),
      deleteMany: () => {
        order.push('write');
        saved = null;
        return Promise.resolve({ count: 1 });
      },
      upsert: (a: { update: Record<string, unknown> }) => {
        order.push('write');
        saved = a.update;
        return Promise.resolve(saved);
      },
    },
  };
  const del = jest.fn();
  const invalidateLists = jest.fn();
  const record = jest.fn();
  const svc = new WalletHoldService(
    { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as never,
    { del } as never,
    {
      balanceView: () =>
        Promise.resolve({
          base: D(seen),
          src: D(src),
          currency: 'SAR',
        }),
      invalidateLists,
    } as never,
    { record } as never,
  );
  return {
    set: (amount: string, currencyCode = 'SAR', note?: string) =>
      svc.set({ userId: '7', amount, currencyCode, note }, 1n),
    saved: () => saved,
    order,
    del,
    invalidateLists,
    record,
  };
}

describe('WalletHoldService.set', () => {
  it('stores the amount and its USD value, under the wallet lock', async () => {
    const w = world();
    await w.set('75.00');
    expect(w.saved()).toMatchObject({
      amountSrc: D('75'),
      currencyCode: 'SAR',
      amountBase: D('20'),
      setBy: 1n,
    });
    expect(w.order).toEqual(['lock', 'write']);
  });

  it('replaces the old hold instead of adding to it', async () => {
    const w = world();
    await w.set('75.00');
    await w.set('100.00');
    expect(w.saved()).toMatchObject({ amountSrc: D('100') });
  });

  it('allows the whole balance, refuses one halala more', async () => {
    const w = world();
    await w.set('375.00');
    await expect(w.set('375.01')).rejects.toThrow(/more than the 375\.00 SAR/);
    expect(w.saved()).toMatchObject({ amountSrc: D('375') });
  });

  it('refuses a hold the balance no longer covers once locked', async () => {
    // 100 USD was read, then a pay-out left 10 USD before the lock was taken.
    const w = world('10.00', '375.00', '100.00');
    await expect(w.set('300.00')).rejects.toThrow(/more than/);
    expect(w.saved()).toBeNull();
  });

  it.each([['0.00'], ['-5.00'], [null]])(
    'refuses a wallet with nothing available (%s)',
    async (locked) => {
      const w = world(locked, locked === '-5.00' ? '-18.75' : '0.00');
      await expect(w.set('5.00')).rejects.toThrow(/no available balance/);
      expect(w.saved()).toBeNull();
    },
  );

  it('refuses a stale currency', async () => {
    await expect(world().set('5.00', 'USD')).rejects.toThrow(/shown in SAR/);
  });

  it('"0" removes it, even when the wallet is empty or in debt', async () => {
    const w = world('-5.00', '-18.75');
    await w.set('0', 'USD');
    expect(w.saved()).toBeNull();
  });

  it('keeps the comment with the hold, and removes both together (144)', async () => {
    const w = world();
    await w.set('75.00', 'SAR', 'Waiting for returns');
    expect(w.saved()).toMatchObject({ note: 'Waiting for returns' });
    // Only the comment changed: still a real change, so it is logged.
    await w.set('75.00', 'SAR', 'Checked');
    expect(w.record).toHaveBeenCalledTimes(2);
    await w.set('75.00', 'SAR', '');
    expect(w.saved()).toMatchObject({ note: null });
    await w.set('0');
    expect(w.saved()).toBeNull();
  });

  it('clears both caches every time and logs only a real change', async () => {
    const w = world();
    await w.set('75.00');
    await w.set('75.00');
    expect(w.del).toHaveBeenCalledTimes(2);
    expect(w.invalidateLists).toHaveBeenCalledTimes(2);
    expect(w.record).toHaveBeenCalledTimes(1);
  });
});
