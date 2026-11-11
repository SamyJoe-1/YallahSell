import { Prisma } from '../prisma/catalog/generated';
import { InvoicesWriteService } from './invoices-write.service';
import { WalletService } from '../wallet/wallet.service';

const D = (v: string | number) => new Prisma.Decimal(v);

/**
 * The owner's scenario, end to end, with a STATEFUL double: the balance and the
 * transaction rows actually change as the service runs, so the assertions are on
 * the resulting numbers, not on which calls happened.
 *
 *   wallet 1000 → withdraw 200 → 800 → edit that withdrawal to 150 → 850
 */
function world(startBalance: string) {
  let balance = D(startBalance);
  const txns = new Map<
    bigint,
    { id: bigint; status: string; grossBase: Prisma.Decimal; grossSrc: Prisma.Decimal; kind: string }
  >();
  const payments = new Map<bigint, Record<string, any>>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  let nextTxn = 100n;
  let nextPay = 1n;

  const move = (delta: Prisma.Decimal) => {
    balance = balance.add(delta);
  };

  const wallet = {
    applyRollupDelta: jest.fn(async (_t: unknown, _u: unknown, d: { withdrawn?: Prisma.Decimal }) => {
      if (d.withdrawn) move(d.withdrawn);
    }),
    applyWithdrawal: jest.fn(async (_t: unknown, p: { amountBase: Prisma.Decimal }) => {
      const id = nextTxn++;
      txns.set(id, {
        id,
        kind: 'payout',
        status: 'approved',
        grossBase: p.amountBase.negated(),
        grossSrc: p.amountBase.negated(),
      });
      move(p.amountBase.negated());
      return id;
    }),
    applyInvoicePayout: jest.fn(async (_t: unknown, p: { amountBase: Prisma.Decimal }) => {
      const id = nextTxn++;
      txns.set(id, { id, kind: 'payout', status: 'approved', grossBase: p.amountBase, grossSrc: p.amountBase });
      move(p.amountBase);
      return id;
    }),
  };

  const tx = {
    // Tagged-template raw SQL: only the locked balance read returns a row; the
    // other FOR UPDATE locks are no-ops. Keyed on the SQL text, not call order.
    $queryRaw: jest.fn(async (strings: TemplateStringsArray) =>
      strings.join('?').includes('SELECT withdrawn_base')
        ? [{ withdrawn_base: balance.toFixed(2) }]
        : [],
    ),
    walletInvoicePayment: {
      findUnique: jest.fn(async (a: { where: { id: bigint } }) => payments.get(a.where.id) ?? null),
      update: jest.fn(async (a: { where: { id: bigint }; data: Record<string, unknown> }) => {
        Object.assign(payments.get(a.where.id)!, a.data);
      }),
      create: jest.fn(async (a: { data: Record<string, unknown> }) => {
        const id = nextPay++;
        payments.set(id, { id, createdAt: new Date(), ...a.data });
        return { id };
      }),
    },
    walletTxn: {
      findUnique: jest.fn(async (a: { where: { id: bigint } }) => txns.get(a.where.id) ?? null),
      update: jest.fn(async (a: { where: { id: bigint }; data: Record<string, unknown> }) => {
        Object.assign(txns.get(a.where.id)!, a.data);
      }),
    },
    walletRollup: { findUnique: jest.fn(async () => ({ withdrawnBase: balance })) },
  };
  const db = {
    $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx),
    walletInvoicePayment: { findUnique: jest.fn(async (a: { where: { id: bigint } }) => payments.get(a.where.id) ?? null) },
    walletRollup: { findUnique: jest.fn(async () => ({ withdrawnBase: balance })) },
    merchantBankAccount: { findFirst: jest.fn(async () => null) },
  };
  const invoices = {
    invalidateLists: jest.fn(),
    resolveCurrencies: jest.fn(async () => new Map([['7', { currency: 'USD', blendedRate: D(1) }]])),
  };
  const svc = new InvoicesWriteService(
    db as never,
    { del: jest.fn() } as never,
    { record: jest.fn() } as never,
    { emit: jest.fn() } as never,
    wallet as never,
    { invalidateLists: jest.fn() } as never,
    invoices as never,
  );
  return { svc, txns, payments, balance: () => balance.toFixed(2) };
}

describe('payment edit — the balance arithmetic the owner asked for', () => {
  it('1000 → withdraw 200 → 800 → edit to 150 → 850', async () => {
    const w = world('1000.00');

    // record the 200 withdrawal through the real service
    await w.svc.recordPayment({ userId: '7', amountSrc: '200.00' } as never, 1n);
    expect(w.balance()).toBe('800.00');

    // the edit
    const id = [...w.payments.keys()][0];
    await w.svc.editPayment(
      { id: id.toString(), amountSrc: '150.00', note: 'fixed', reason: 'typed the wrong number' } as never,
      1n,
    );
    expect(w.balance()).toBe('850.00');

    // notes are verbatim: reason on the old one, the typed note on the new one
    const pays = [...w.payments.values()];
    expect(pays.find((p) => p.status === 'rejected')!.note).toBe('typed the wrong number');
    expect(pays.find((p) => p.status === 'approved')!.note).toBe('fixed');
    // and the new txn points back at the rejected one
    const newTxn = [...w.txns.values()].find((t) => t.status === 'approved') as { replacesTxnId?: bigint };
    const oldTxn = [...w.txns.values()].find((t) => t.status === 'rejected')!;
    expect(newTxn.replacesTxnId).toBe(oldTxn.id);

    // exactly one live withdrawal of 150 remains; the 200 is rejected
    const live = [...w.txns.values()].filter((t) => t.status === 'approved');
    const dead = [...w.txns.values()].filter((t) => t.status === 'rejected');
    expect(live.map((t) => t.grossBase.toFixed(2))).toEqual(['-150.00']);
    expect(dead.map((t) => t.grossBase.toFixed(2))).toEqual(['-200.00']);
    // the live txns add up to the balance change from the start
    const sumLive = live.reduce((s, t) => s.add(t.grossBase), D(0));
    expect(D('1000.00').add(sumLive).toFixed(2)).toBe('850.00');
  });

  it('editing the same payment twice in a row ends on the LAST amount (1000 → 800 → 850 → 900)', async () => {
    const w = world('1000.00');
    await w.svc.recordPayment({ userId: '7', amountSrc: '200.00' } as never, 1n);
    const first = [...w.payments.keys()][0];
    await w.svc.editPayment({ id: first.toString(), amountSrc: '150.00', reason: 'first fix' } as never, 1n);
    // the edit created a NEW payment row; edit that one
    const second = [...w.payments.entries()].find(([, p]) => p.status === 'approved')![0];
    await w.svc.editPayment({ id: second.toString(), amountSrc: '100.00', reason: 'second fix' } as never, 1n);
    expect(w.balance()).toBe('900.00');
    const live = [...w.txns.values()].filter((t) => t.status === 'approved');
    expect(live.map((t) => t.grossBase.toFixed(2))).toEqual(['-100.00']);
  });

  it('editing UP works too (1000 → 800 → edit to 300 → 700)', async () => {
    const w = world('1000.00');
    await w.svc.recordPayment({ userId: '7', amountSrc: '200.00' } as never, 1n);
    const id = [...w.payments.keys()][0];
    await w.svc.editPayment({ id: id.toString(), amountSrc: '300.00', reason: 'was too low' } as never, 1n);
    expect(w.balance()).toBe('700.00');
  });

  it('a refused edit (too large) leaves the balance where it was', async () => {
    const w = world('1000.00');
    await w.svc.recordPayment({ userId: '7', amountSrc: '200.00' } as never, 1n);
    const id = [...w.payments.keys()][0];
    await expect(
      w.svc.editPayment({ id: id.toString(), amountSrc: '5000.00', reason: 'too much' } as never, 1n),
    ).rejects.toThrow(/more than/);
    // NOTE: in production the thrown error rolls the whole DB transaction back
    // (old row stays approved, balance stays 800). This double has no rollback,
    // so only the "refused" part is asserted here.
  });
});

describe('Total Withdrawn counts only APPROVED withdrawals', () => {
  it('ignores the rejected row an edit leaves behind (the 780-vs-600 bug)', async () => {
    const rows = [
      { status: 'approved', kind: 'payout', grossBase: D('-106.68'), grossSrc: D('-400.00'), currencyCode: 'SAR' },
      { status: 'approved', kind: 'payout', grossBase: D('-25.68'), grossSrc: D('-96.28'), currencyCode: 'SAR' },
      { status: 'rejected', kind: 'payout', grossBase: D('-48.01'), grossSrc: D('-180.00'), currencyCode: 'SAR' },
      { status: 'approved', kind: 'payout', grossBase: D('-27.74'), grossSrc: D('-104.00'), currencyCode: 'SAR' },
    ];
    const db = {
      walletTxn: {
        // honours the WHERE the service sends, like MySQL would
        groupBy: jest.fn(async (a: { where: { status?: string; kind: string } }) => {
          const hit = rows.filter(
            (r) => r.kind === a.where.kind && (a.where.status === undefined || r.status === a.where.status),
          );
          return [
            {
              currencyCode: 'SAR',
              _sum: {
                grossBase: hit.reduce((s, r) => s.add(r.grossBase), D(0)),
                grossSrc: hit.reduce((s, r) => s.add(r.grossSrc), D(0)),
              },
            },
          ];
        }),
      },
    };
    const svc = Object.create(WalletService.prototype) as { db: unknown; totalWithdrawn: (u: bigint) => Promise<{ base: Prisma.Decimal; local: { amount: string; currency: string } }> };
    svc.db = db;
    const out = await svc.totalWithdrawn(7n);
    // 400 + 96.28 + 104 = 600.28 SAR — NOT 780.28
    expect(out.local).toEqual({ amount: '600.28', currency: 'SAR' });
    expect(out.base.toFixed(2)).toBe('160.10'); // 106.68 + 25.68 + 27.74
  });
});
