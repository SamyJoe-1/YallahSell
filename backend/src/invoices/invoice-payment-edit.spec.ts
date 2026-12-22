import { Prisma } from '../prisma/catalog/generated';
import { InvoicesWriteService } from './invoices-write.service';

const D = (v: string | number) => new Prisma.Decimal(v);
const DAY = 86_400_000;

interface Opts {
  status?: 'approved' | 'pending' | 'rejected';
  approvedDaysAgo?: number;
  /** Balance AFTER the old payment is backed out (what the new one is checked against). */
  restoredBalance?: string;
}

/**
 * `editPayment` with a recording double: a withdrawal of 20.00 USD approved
 * `approvedDaysAgo` days ago, merchant 7, restored balance 100.00.
 */
function makeService(opts: Opts = {}) {
  const old = {
    id: 5n,
    userId: 7n,
    direction: 'withdrawal',
    status: opts.status ?? 'approved',
    walletTxnId: 50n,
    amountSrc: D('20.00'),
    amountBase: D('20.00'),
    currencyCode: 'USD',
    blendedRate: D(1),
    bankAccountId: null,
    proofPath: null,
    note: 'wrong note',
    decidedAt: new Date(Date.now() - (opts.approvedDaysAgo ?? 2) * DAY),
    createdAt: new Date(Date.now() - (opts.approvedDaysAgo ?? 2) * DAY),
  };
  const oldTxn = {
    id: 50n,
    userId: 7n,
    status: 'approved',
    grossBase: D('-20.00'),
    grossSrc: D('-20.00'),
    currencyCode: 'USD',
  };

  const calls = {
    txnUpdates: [] as Record<string, unknown>[],
    paymentUpdates: [] as Record<string, unknown>[],
    paymentCreates: [] as Record<string, unknown>[],
    rollups: [] as { delta: Record<string, Prisma.Decimal>; j: Record<string, unknown> }[],
    withdrawals: [] as Record<string, unknown>[],
  };

  // 1st + 2nd raw call are the two FOR UPDATE locks; the 3rd is the balance
  // read inside commitApprovedTx.
  let raw = 0;
  const tx = {
    $queryRaw: jest.fn(async () => {
      raw += 1;
      return raw <= 2 ? [] : [{ withdrawn_base: opts.restoredBalance ?? '100.00' }];
    }),
    walletInvoicePayment: {
      findUnique: jest.fn(async () => old),
      update: jest.fn(async (a: Record<string, unknown>) => {
        calls.paymentUpdates.push(a);
      }),
      create: jest.fn(async (a: { data: Record<string, unknown> }) => {
        calls.paymentCreates.push(a.data);
        return { id: 6n };
      }),
    },
    walletTxn: {
      findUnique: jest.fn(async () => oldTxn),
      update: jest.fn(async (a: Record<string, unknown>) => {
        calls.txnUpdates.push(a);
      }),
    },
    walletRollup: {
      findUnique: jest.fn(async () => ({ withdrawnBase: D(opts.restoredBalance ?? '100.00') })),
    },
    walletHold: { findUnique: jest.fn(async () => null) },
  };
  const db = {
    $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx),
    walletInvoicePayment: { findUnique: jest.fn(async () => ({ userId: 7n })) },
    merchantBankAccount: { findFirst: jest.fn(async () => null) },
  };
  const wallet = {
    applyRollupDelta: jest.fn(
      async (_t: unknown, _u: unknown, delta: Record<string, Prisma.Decimal>, j: Record<string, unknown>) => {
        calls.rollups.push({ delta, j });
      },
    ),
    applyWithdrawal: jest.fn(async (_t: unknown, p: Record<string, unknown>) => {
      calls.withdrawals.push(p);
      return 99n;
    }),
    applyInvoicePayout: jest.fn(async () => 98n),
  };
  const cache = { del: jest.fn() };
  const walletRead = { invalidateLists: jest.fn() };
  const invoices = {
    invalidateLists: jest.fn(),
    resolveCurrencies: jest.fn(
      async () => new Map([['7', { currency: 'USD', blendedRate: D(1) }]]),
    ),
  };
  const activity = { record: jest.fn() };
  const svc = new InvoicesWriteService(
    db as never,
    cache as never,
    activity as never,
    {} as never,
    wallet as never,
    walletRead as never,
    invoices as never,
  );
  return { svc, calls, wallet, cache, walletRead, invoices, activity };
}

const input = (over: Record<string, unknown> = {}) => ({
  id: '5',
  amountSrc: '15.00',
  note: 'right note',
  reason: 'Wrong amount and note',
  ...over,
});

describe('InvoicesWriteService.editPayment', () => {
  it('rejects the old pair, backs the old move out, applies the new one', async () => {
    const t = makeService();
    const newId = await t.svc.editPayment(input() as never, 1n);

    expect(newId).toBe(6n);
    // old txn + old payment both flipped to rejected, with the reason
    expect(t.calls.txnUpdates[0]).toMatchObject({
      where: { id: 50n },
      data: { status: 'rejected' },
    });
    expect(t.calls.paymentUpdates[0]).toMatchObject({
      where: { id: 5n },
      data: { status: 'rejected' },
    });
    // the old -20.00 move is backed out as +20.00 …
    expect(t.calls.rollups[0].delta.withdrawn.toFixed(2)).toBe('20.00');
    expect(t.calls.rollups[0].j).toMatchObject({ event: 'txn_corrected', walletTxnId: 50n });
    // … and the new 15.00 withdrawal goes through the normal money path
    expect(t.calls.withdrawals).toHaveLength(1);
    expect((t.calls.withdrawals[0].amountBase as Prisma.Decimal).toFixed(2)).toBe('15.00');
    expect(t.calls.paymentCreates[0]).toMatchObject({
      userId: 7n,
      direction: 'withdrawal',
      status: 'approved',
      walletTxnId: 99n,
    });
    // NOTES are exactly what the admin typed — nothing appended:
    expect(t.calls.paymentCreates[0].note).toBe('right note');
    expect(t.calls.paymentUpdates[0]).toMatchObject({
      data: { note: 'Wrong amount and note' },
    });
    expect(t.calls.txnUpdates[0]).toMatchObject({
      data: { note: 'Wrong amount and note' },
    });
    // the old → new link is a column, not text in the note
    expect(t.calls.txnUpdates[1]).toMatchObject({
      where: { id: 99n },
      data: { replacesTxnId: 50n },
    });
  });

  it('an empty new note stays empty (no system text is put in it)', async () => {
    const t = makeService();
    await t.svc.editPayment(input({ note: '   ' }) as never, 1n);
    expect(t.calls.paymentCreates[0].note).toBeNull();
  });

  it('invalidates both list caches and logs the edit', async () => {
    const t = makeService();
    await t.svc.editPayment(input() as never, 1n);
    expect(t.cache.del).toHaveBeenCalled();
    expect(t.walletRead.invalidateLists).toHaveBeenCalled();
    expect(t.invoices.invalidateLists).toHaveBeenCalled();
    expect(t.activity.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'invoice_payment.edited' }),
    );
  });

  it('refuses after the 7-day window', async () => {
    const t = makeService({ approvedDaysAgo: 8 });
    await expect(t.svc.editPayment(input() as never, 1n)).rejects.toThrow(/7 days/);
    expect(t.calls.rollups).toHaveLength(0);
    expect(t.calls.withdrawals).toHaveLength(0);
  });

  it('accepts a payment approved just inside the window', async () => {
    const t = makeService({ approvedDaysAgo: 6.9 });
    await expect(t.svc.editPayment(input() as never, 1n)).resolves.toBe(6n);
  });

  it('refuses a payment that is not approved (e.g. already edited)', async () => {
    const t = makeService({ status: 'rejected' });
    await expect(t.svc.editPayment(input() as never, 1n)).rejects.toThrow(/Only an approved/);
    expect(t.calls.rollups).toHaveLength(0);
  });

  it('requires a reason', async () => {
    const t = makeService();
    await expect(t.svc.editPayment(input({ reason: ' ' }) as never, 1n)).rejects.toThrow(/reason/);
    expect(t.calls.txnUpdates).toHaveLength(0);
  });

  it('refuses a new amount above the restored balance (whole edit rolls back)', async () => {
    const t = makeService({ restoredBalance: '100.00' });
    await expect(
      t.svc.editPayment(input({ amountSrc: '150.00' }) as never, 1n),
    ).rejects.toThrow(/more than/);
    // nothing new was created; in prod the thrown error rolls the DB tx back
    expect(t.calls.withdrawals).toHaveLength(0);
    expect(t.calls.paymentCreates).toHaveLength(0);
  });

  it('can flip the side to an invoice payment', async () => {
    const t = makeService({ restoredBalance: '-50.00' });
    await t.svc.editPayment(input({ direction: 'invoice', amountSrc: '30.00' }) as never, 1n);
    expect(t.wallet.applyInvoicePayout).toHaveBeenCalledTimes(1);
    expect(t.calls.withdrawals).toHaveLength(0);
    expect(t.calls.paymentCreates[0]).toMatchObject({ direction: 'invoice' });
  });
});
