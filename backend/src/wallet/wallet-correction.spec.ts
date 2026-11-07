import { Prisma } from '../prisma/catalog/generated';
import { WalletCorrectionService } from './wallet-correction.service';
import { WalletWriteService } from './wallet-write.service';
import {
  buildOrderDraft,
  computeOrderCorrection,
  type CorrectedBreakdown,
} from './wallet-correction.calc';

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);

/** The screenshot's transaction: 160 primary, 23 fees, 137 payout, rate 3.75. */
const original: CorrectedBreakdown = {
  primaryTotal: '160.00',
  primaryCostTotal: '0.00',
  deliveryFee: '0.00',
  callcenterFee: '0.00',
  deliveryLegFee: '0.00',
  rtoFee: '0.00',
  primaryNet: '160.00',
  liftTotal: '0.00',
  liftCostTotal: '0.00',
  liftProfit: '0.00',
  marketerLiftNet: '0.00',
  liftFeesTotal: '0.00',
  liftNetAfterFees: '0.00',
  companyLiftNet: '0.00',
  freeGiftCost: '0.00',
  feesTotal: '23.00',
  payout: '137.00',
  exchangeRate: '3.750000',
};
const fees = [
  { feeKey: 'order.delivered', label: 'Per delivered order', amount: '19.00' },
  { feeKey: 'order.fulfillment', label: 'Fulfillment', amount: '4.00' },
];

describe('computeOrderCorrection / buildOrderDraft', () => {
  it('an UNEDITED draft reproduces the original payout to the cent', () => {
    const draft = buildOrderDraft({ breakdown: original, costLines: [], fees });
    const r = computeOrderCorrection(draft, original.exchangeRate);
    expect(r.breakdown.payout).toBe('137.00');
    expect(r.breakdown.primaryNet).toBe('160.00');
    expect(draft.fees).toHaveLength(2); // no residual row needed
  });

  it('a hidden carve-out (company share) is absorbed, not lost', () => {
    const b = { ...original, marketerLiftNet: '10.00', liftTotal: '30.00', liftCostTotal: '5.00', payout: '147.00', feesTotal: '23.00' };
    const draft = buildOrderDraft({ breakdown: b, costLines: [], fees });
    expect(draft.liftOther).toBe('-15.00');
    expect(computeOrderCorrection(draft, b.exchangeRate).breakdown.payout).toBe('147.00');
  });

  it('a fees-column mismatch becomes ONE visible adjustment row', () => {
    const b = { ...original, payout: '130.00' };
    const draft = buildOrderDraft({ breakdown: b, costLines: [], fees });
    expect(draft.fees.at(-1)).toMatchObject({ feeKey: 'adjustment', amount: '7.00' });
    expect(computeOrderCorrection(draft, b.exchangeRate).breakdown.payout).toBe('130.00');
  });

  it('targetPayout (the real row amount) wins over a disagreeing breakdown', () => {
    // The displayed breakdown says 137.00 but the wallet row really holds -0.70.
    const draft = buildOrderDraft({
      breakdown: original,
      costLines: [],
      fees,
      targetPayout: '-0.70',
    });
    expect(computeOrderCorrection(draft, original.exchangeRate).breakdown.payout).toBe('-0.70');
  });

  it('forgotten fee: adding a row lowers the payout by exactly that amount', () => {
    const draft = buildOrderDraft({ breakdown: original, costLines: [], fees });
    draft.fees.push({ feeKey: 'manual', label: 'Forgotten fee', amount: '5.50' });
    const r = computeOrderCorrection(draft, original.exchangeRate);
    expect(r.breakdown.payout).toBe('131.50');
    expect(r.breakdown.feesTotal).toBe('28.50');
  });

  it('cost lines drive the cost totals when present', () => {
    const draft = buildOrderDraft({
      breakdown: original,
      costLines: [{ productId: 1, kind: 'primary', qty: 2, unitCost: '10.00' }],
      fees,
    });
    // Unedited: the 20.00 the lines explain is absorbed, net stays 160.
    expect(computeOrderCorrection(draft, original.exchangeRate).breakdown.primaryNet).toBe('160.00');
    // Edit the unit cost 10 -> 15: cost 20 -> 30, net drops by exactly 10.
    const r = computeOrderCorrection(
      { ...draft, costLines: [{ productId: 1, kind: 'primary', qty: 2, unitCost: '15.00' }] },
      original.exchangeRate,
    );
    expect(r.breakdown.primaryCostTotal).toBe('30.00');
    expect(r.breakdown.primaryNet).toBe('150.00');
  });
});

// ── correct(): the DB transaction, with a recording double ───────────────────

function makeService(opts: { status: 'approved' | 'pending' | 'rejected' }) {
  const old = {
    id: 10n,
    userId: 7n,
    kind: 'order',
    orderId: 500n,
    epoch: 1,
    revision: 0,
    replacesTxnId: null,
    grossBase: D('36.54'),
    grossSrc: D('137.00'),
    currencyCode: 'SAR',
    sourceUserId: null,
    status: opts.status,
    note: null,
    correction: null,
  };
  const created: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const rollups: { userId: bigint; delta: Record<string, Prisma.Decimal>; j: Record<string, unknown> }[] = [];
  const tx = {
    $queryRaw: jest.fn(async () => []),
    walletTxn: {
      findUnique: jest.fn(async () => old),
      create: jest.fn(async (a: { data: Record<string, unknown> }) => {
        created.push(a.data);
        return { id: 11n };
      }),
      update: jest.fn(async (a: Record<string, unknown>) => {
        updates.push(a);
      }),
    },
    order: { findUnique: jest.fn(async () => ({ exchangeRate: D('3.75') })) },
    // any order-side write would blow up the test
    orderLedger: { createMany: jest.fn(), create: jest.fn() },
    orderFee: { create: jest.fn(), createMany: jest.fn() },
  };
  const db = {
    $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx),
    walletTxn: { findUnique: jest.fn(async () => ({ userId: 7n })) },
  };
  const cache = { del: jest.fn(), bumpVersion: jest.fn() };
  const activity = { record: jest.fn() };
  const write = new WalletWriteService(
    db as never, cache as never, activity as never, {} as never, {} as never,
  );
  jest.spyOn(write, 'applyRollupDelta').mockImplementation(async (_t, userId, delta, j) => {
    rollups.push({ userId, delta: delta as never, j: j as never });
  });
  const wallet = { invalidateLists: jest.fn() };
  const svc = new WalletCorrectionService(
    db as never, cache as never, activity as never, write, wallet as never,
  );
  return { svc, tx, created, updates, rollups, cache, wallet };
}

const input = (over: Record<string, unknown> = {}) => ({
  txnId: '10',
  note: 'Forgot the packaging fee',
  primaryTotal: '160.00',
  primaryCostTotal: '0.00',
  deliveryLegFee: '0.00',
  callcenterFee: '0.00',
  rtoFee: '0.00',
  primaryOther: '0.00',
  liftTotal: '0.00',
  liftCostTotal: '0.00',
  freeGiftCost: '0.00',
  liftOther: '0.00',
  costLines: [],
  fees: [
    { feeKey: 'order.delivered', label: 'Per delivered order', amount: '19.00' },
    { feeKey: 'order.fulfillment', label: 'Fulfillment', amount: '4.00' },
    { feeKey: 'manual', label: 'Packaging', amount: '7.50' },
  ],
  ...over,
});

describe('WalletCorrectionService.correct', () => {
  it('rejects old, writes revision+1, moves the card by old-out / new-in', async () => {
    const t = makeService({ status: 'approved' });
    const r = await t.svc.correct(input(), 1n);
    expect(r.newTxnId).toBe(11n);

    expect(t.created[0]).toMatchObject({
      revision: 1,
      replacesTxnId: 10n,
      status: 'approved',
      grossSrc: D('129.50'),
    });
    expect((t.created[0].grossBase as Prisma.Decimal).toFixed(2)).toBe('34.53');
    expect(t.updates[0]).toMatchObject({
      where: { id: 10n },
      data: { status: 'rejected', note: 'Forgot the packaging fee' },
    });
    // two deltas: old backed out of withdrawn, new added to withdrawn
    expect(t.rollups).toHaveLength(2);
    expect(t.rollups[0].delta.withdrawn.toFixed(2)).toBe('-36.54');
    expect(t.rollups[1].delta.withdrawn.toFixed(2)).toBe('34.53');
    expect(t.cache.del).toHaveBeenCalled();
    expect(t.wallet.invalidateLists).toHaveBeenCalled();
  });

  it('never touches the order side', async () => {
    const t = makeService({ status: 'approved' });
    await t.svc.correct(input(), 1n);
    expect(t.tx.orderLedger.createMany).not.toHaveBeenCalled();
    expect(t.tx.orderLedger.create).not.toHaveBeenCalled();
    expect(t.tx.orderFee.create).not.toHaveBeenCalled();
    expect(t.tx.orderFee.createMany).not.toHaveBeenCalled();
  });

  it('a held (pending) row is corrected inside the PENDING card', async () => {
    const t = makeService({ status: 'pending' });
    await t.svc.correct(input(), 1n);
    expect(t.created[0]).toMatchObject({ status: 'pending' });
    expect(t.rollups[0].delta.pending.toFixed(2)).toBe('-36.54');
    expect(t.rollups[1].delta.pending.toFixed(2)).toBe('34.53');
  });

  it('refuses a rejected row, a missing note, and a zero result', async () => {
    await expect(makeService({ status: 'rejected' }).svc.correct(input(), 1n)).rejects.toThrow(/already rejected/);
    await expect(makeService({ status: 'approved' }).svc.correct(input({ note: ' ' }), 1n)).rejects.toThrow(/reason/);
    await expect(
      makeService({ status: 'approved' }).svc.correct(
        input({ fees: [{ feeKey: 'manual', label: 'Everything', amount: '160.00' }] }),
        1n,
      ),
    ).rejects.toThrow(/move 0/);
  });

  it('a duplicate-key on the replacement (double click / 2 admins) is a clean conflict', async () => {
    const t = makeService({ status: 'approved' });
    t.tx.walletTxn.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
    );
    await expect(t.svc.correct(input(), 1n)).rejects.toThrow(/already corrected/);
    expect(t.rollups).toHaveLength(0);
  });
});
