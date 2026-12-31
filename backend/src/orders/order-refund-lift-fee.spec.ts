/**
 * A refund keeps the fees for work done, but gives the up-sell / cross-sell fee
 * back to whoever paid it (merchant, or the agency on "Billing on agency").
 */
import { Prisma } from '../prisma/catalog/generated';
import { WalletWriteService } from '../wallet/wallet-write.service';
import { OrderApplyService, type ApplyContext } from './order-apply.service';

const D = (v: string | number) => new Prisma.Decimal(v);
const MERCHANT = 856n;
const AGENCY = 77n;

interface Row {
  userId: bigint | null;
  account: string;
  amount: Prisma.Decimal;
  baseAmount: Prisma.Decimal;
}

/** Order #36739 on live: 282.60 SAR, delivery + call center 25, up-sell fee 8. */
function setup(payer: bigint | null, fees: Record<string, number>) {
  const total = Object.values(fees).reduce((a, b) => a + b, 0);
  const pos = fees['order.pos'] ?? 0;
  const row = (userId: bigint | null, account: string, amount: number): Row => ({
    userId,
    account,
    amount: D(amount),
    baseAmount: D(amount).div(3.75).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
  });
  const ledger: Row[] = [
    row(MERCHANT, 'marketer_primary', 100),
    row(payer ?? MERCHANT, 'fees', -(total - (payer ? pos : 0))),
    row(null, 'fees', total),
    ...(payer ? [row(MERCHANT, 'fees', -pos), row(payer, 'fees', -25)] : []),
  ];
  let feeRows = Object.entries(fees).map(([feeKey, v]) => ({ feeKey, amount: D(v) }));
  const update = jest.fn();
  const wanted = (keys: string[]) => feeRows.filter((f) => keys.includes(f.feeKey));
  const tx = {
    order: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), update },
    orderFee: {
      aggregate: ({ where }: { where: { feeKey: { in: string[] } } }) => {
        const r = wanted(where.feeKey.in);
        return Promise.resolve({
          _sum: { amount: r.length ? r.reduce((s, f) => s.add(f.amount), D(0)) : null },
        });
      },
      deleteMany: ({ where }: { where: { feeKey: { in: string[] } } }) => {
        feeRows = feeRows.filter((f) => !where.feeKey.in.includes(f.feeKey));
        return Promise.resolve();
      },
    },
    orderLedger: {
      groupBy: () => {
        const by = new Map<string, Row>();
        for (const r of ledger) {
          const k = `${r.userId}:${r.account}`;
          const c = by.get(k);
          by.set(k, {
            ...r,
            amount: r.amount.add(c?.amount ?? 0),
            baseAmount: r.baseAmount.add(c?.baseAmount ?? 0),
          });
        }
        return Promise.resolve([...by.values()].map((r) => ({ ...r, _sum: r })));
      },
      createMany: ({ data }: { data: Row[] }) => {
        ledger.push(...data);
        return Promise.resolve();
      },
      aggregate: ({ where }: { where: { userId: bigint; account: string } }) => {
        const r = ledger.filter((l) => l.userId === where.userId && l.account === where.account);
        return Promise.resolve({
          _sum: {
            amount: r.reduce((s, l) => s.add(l.amount), D(0)),
            baseAmount: r.reduce((s, l) => s.add(l.baseAmount), D(0)),
          },
        });
      },
    },
  };
  const wallet = {
    assertRefundable: jest.fn(),
    onRefunded: jest.fn(),
    onAgencyFeeRefunded: jest.fn(),
  };
  const svc = Object.create(OrderApplyService.prototype) as OrderApplyService;
  Object.assign(svc, {
    wallet,
    traderWallet: { onRefunded: jest.fn() },
    restoreStock: jest.fn(),
    refreshProjection: jest.fn(),
  });
  const order = {
    id: 36739n,
    epoch: 1,
    type: 'drop_shipping',
    status: 'delivered',
    payment: 'paid',
    financeManaged: true,
    merchantId: MERCHANT,
    feePayerId: payer,
    feeProfileId: null,
    deliveryFee: D(25),
    callcenterFee: D(0),
    currencyCode: 'SAR',
    exchangeRate: D('3.75'),
  } as unknown as ApplyContext;
  return {
    run: () => svc.refund(tx as never, order, 1n),
    charged: () => (wallet.onRefunded.mock.calls[0][3] as Prisma.Decimal).toFixed(2),
    feeKeys: () => feeRows.map((f) => f.feeKey),
    feesLeft: (u: bigint | null) =>
      ledger
        .filter((l) => l.userId === u && l.account === 'fees')
        .reduce((s, l) => s.add(l.amount), D(0))
        .toFixed(2),
    update,
    wallet,
  };
}

describe('refund gives the up-sell / cross-sell fee back', () => {
  it('order #36739: charges 25, not 33', async () => {
    const t = setup(null, { 'order.upsell': 8 });
    expect(await t.run()).toBe(true);
    expect(t.charged()).toBe('-25.00');
    expect(t.feesLeft(null)).toBe('25.00');
    expect(t.feeKeys()).toEqual([]);
    expect(t.update.mock.calls[0][0].data.feesTotal.decrement.toFixed(2)).toBe('8.00');
  });

  it('cross-sell goes back too; POS stays', async () => {
    const t = setup(null, { 'order.upsell': 8, 'order.crosssell': 6, 'order.pos': 3 });
    await t.run();
    expect(t.charged()).toBe('-28.00');
    expect(t.feeKeys()).toEqual(['order.pos']);
  });

  it('no up/cross-sell fee: nothing changes from before', async () => {
    const t = setup(null, { 'order.pos': 3 });
    await t.run();
    expect(t.charged()).toBe('-28.00');
    expect(t.update.mock.calls[0][0].data).not.toHaveProperty('feesTotal');
  });

  it('agency paid: the fee goes back to the agency, never the merchant', async () => {
    const t = setup(AGENCY, { 'order.upsell': 8, 'order.pos': 3 });
    await t.run();
    expect(t.charged()).toBe('-3.00');
    expect(t.feesLeft(AGENCY)).toBe('-25.00');
    const [, , payer, , src] = t.wallet.onAgencyFeeRefunded.mock.calls[0];
    expect(payer).toBe(AGENCY);
    expect(src.toFixed(2)).toBe('8.00');
  });
});

describe('WalletWriteService.onAgencyFeeRefunded', () => {
  const run = async (gross: string, status = 'approved') => {
    const old = {
      id: 5n, revision: 0, status, currencyCode: 'SAR', sourceUserId: MERCHANT,
      grossBase: D(gross), grossSrc: D(gross).mul('3.75'),
    };
    const tx = {
      walletTxn: {
        findFirst: jest.fn().mockResolvedValue(old),
        update: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 6n }),
      },
    };
    const applyRollupDelta = jest.fn();
    const svc = Object.create(WalletWriteService.prototype) as WalletWriteService;
    Object.assign(svc, { applyRollupDelta });
    await svc.onAgencyFeeRefunded(
      tx as never,
      { id: 1n, epoch: 1, merchantId: MERCHANT, currencyCode: 'SAR' } as never,
      AGENCY, D('2.13'), D(8), 1n,
    );
    return { tx, delta: applyRollupDelta.mock.calls[0][2] };
  };

  it('replaces the charge with a smaller one and credits the difference', async () => {
    const { tx, delta } = await run('-8.80');
    expect(tx.walletTxn.update.mock.calls[0][0].data.status).toBe('rejected');
    const row = tx.walletTxn.create.mock.calls[0][0].data;
    expect(row.grossBase.toFixed(2)).toBe('-6.67');
    expect(row).toMatchObject({ revision: 1, replacesTxnId: 5n, status: 'approved' });
    expect(delta.withdrawn.toFixed(2)).toBe('2.13');
  });

  it('nothing left to charge: no replacement row', async () => {
    const { tx } = await run('-2.13');
    expect(tx.walletTxn.create).not.toHaveBeenCalled();
  });

  it('a held charge moves the pending card', async () => {
    const { delta } = await run('-8.80', 'pending');
    expect(delta.pending.toFixed(2)).toBe('2.13');
  });
});
