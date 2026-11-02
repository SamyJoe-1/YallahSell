import { Prisma } from '../prisma/catalog/generated';
import { WalletWriteService } from './wallet-write.service';

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);

const order = {
  id: 500n,
  epoch: 1,
  merchantId: 20n,
  currencyCode: 'EGP',
  countryId: 7,
  exchangeRate: D('50'),
};

/** A tx double that records writes. `rate` drives the rate lookup. */
function makeTx(opts: { rate: string | null }) {
  const created: Array<Record<string, unknown>> = [];
  const journal: Array<Record<string, unknown>> = [];
  const rollups: Array<Record<string, unknown>> = [];
  const tx = {
    // writeJournal's balance read
    $queryRaw: jest.fn(async () => [{ withdrawn_base: '10.00' }]),
    affiliateCommissionRate: {
      findUnique: jest.fn(async () =>
        opts.rate == null ? null : { amount: D(opts.rate) },
      ),
    },
    walletTxn: {
      create: jest.fn(async (a: { data: Record<string, unknown> }) => {
        created.push(a.data);
        return { id: 900n };
      }),
      findFirst: jest.fn(async () => null),
    },
    walletRollup: {
      upsert: jest.fn(async (a: Record<string, unknown>) => {
        rollups.push(a);
      }),
    },
    walletJournal: {
      create: jest.fn(async (a: { data: Record<string, unknown> }) => {
        journal.push(a.data);
      }),
      findFirst: jest.fn(async () => null),
    },
  };
  return { tx, created, journal, rollups };
}

describe('WalletWriteService.onCommission (099)', () => {
  let referrer: bigint | null = null;
  const referrals = { referrerOf: jest.fn(async () => referrer) };
  const svc = new WalletWriteService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    referrals as never,
  );
  const run = (tx: unknown) =>
    svc.onCommission(tx as Prisma.TransactionClient, order);
  const given = (r: bigint | null): void => {
    referrer = r;
  };

  it('credits the referrer: rate / exchangeRate in USD, merchant recorded', async () => {
    const { tx, created, rollups, journal } = makeTx({ rate: '100.00' });
    given(10n);
    await run(tx);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      userId: 10n,
      kind: 'commission',
      orderId: 500n,
      epoch: 1,
      sourceUserId: 20n,
      status: 'approved',
      currencyCode: 'EGP',
    });
    expect((created[0].grossBase as Prisma.Decimal).toFixed(2)).toBe('2.00');
    expect((created[0].grossSrc as Prisma.Decimal).toFixed(2)).toBe('100.00');
    expect(rollups).toHaveLength(1);
    expect(journal[0]).toMatchObject({ userId: 10n, event: 'commission' });
  });

  it('does nothing for an organic merchant (no referrer)', async () => {
    const { tx, created, rollups } = makeTx({ rate: '100' });
    given(null);
    await run(tx);
    expect(created).toHaveLength(0);
    expect(rollups).toHaveLength(0);
    // The whole point of the index: no rate lookup, no query at all.
    expect(tx.affiliateCommissionRate.findUnique).not.toHaveBeenCalled();
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('does nothing when the referrer has no rate for the country', async () => {
    const { tx, created } = makeTx({ rate: null });
    given(10n);
    await run(tx);
    expect(created).toHaveLength(0);
  });

  it('never pays a merchant for his own orders', async () => {
    const { tx, created } = makeTx({ rate: '100' });
    given(20n);
    await run(tx);
    expect(created).toHaveLength(0);
  });

  it('is idempotent: a duplicate (user, kind, order, epoch) is swallowed', async () => {
    const { tx, rollups } = makeTx({ rate: '100' });
    given(10n);
    tx.walletTxn.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await run(tx);
    expect(rollups).toHaveLength(0);
  });
});

import { ReferralIndexService } from './referral-index.service';

describe('ReferralIndexService', () => {
  const make = (doc: Record<string, string>) => {
    const cache = {
      getOrLoad: jest.fn(async () => doc),
      del: jest.fn(async () => undefined),
    };
    const db = { $queryRaw: jest.fn() };
    return {
      cache,
      svc: new ReferralIndexService(cache as never, db as never),
    };
  };

  it('answers referred and organic merchants from one loaded document', async () => {
    const { svc, cache } = make({ '20': '10' });
    expect(await svc.referrerOf(20n)).toBe(10n);
    expect(await svc.referrerOf(21n)).toBeNull();
    // many checks (a bulk run) = still ONE document load
    for (let i = 0; i < 500; i++) await svc.referrerOf(BigInt(1000 + i));
    expect(cache.getOrLoad).toHaveBeenCalledTimes(1);
  });

  it('reloads after invalidate()', async () => {
    const { svc, cache } = make({});
    await svc.referrerOf(1n);
    await svc.invalidate();
    await svc.referrerOf(1n);
    expect(cache.del).toHaveBeenCalledWith('aff:referrals');
    expect(cache.getOrLoad).toHaveBeenCalledTimes(2);
  });
});
