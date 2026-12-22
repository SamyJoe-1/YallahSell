import { Prisma } from '../prisma/catalog/generated';
import { InvoicesWriteService } from './invoices-write.service';

const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);

/** Drives the private `commitApproved` with a faked transaction. */
async function commit(
  direction: 'withdrawal' | 'invoice',
  balance: string,
  amountBase: string,
  existingId: bigint | null,
) {
  const created: Record<string, unknown>[] = [];
  const updated: Record<string, unknown>[] = [];
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ withdrawn_base: balance }]),
    walletHold: { findUnique: jest.fn().mockResolvedValue(null) },
    walletInvoicePayment: {
      create: jest.fn((a: { data: Record<string, unknown> }) => {
        created.push(a.data);
        return Promise.resolve({ id: BigInt(1) });
      }),
      update: jest.fn((a: { data: Record<string, unknown> }) => {
        updated.push(a.data);
        return Promise.resolve({});
      }),
    },
  };
  const svc = Object.create(InvoicesWriteService.prototype) as unknown as {
    db: unknown;
    wallet: unknown;
    commitApproved: (...a: unknown[]) => Promise<bigint>;
  };
  svc.db = { $transaction: (cb: (t: typeof tx) => unknown) => cb(tx) };
  svc.wallet = {
    applyWithdrawal: jest.fn().mockResolvedValue(BigInt(9)),
    applyInvoicePayout: jest.fn().mockResolvedValue(BigInt(9)),
  };
  await svc.commitApproved(
    {
      userId: BigInt(5),
      direction,
      amountSrc: D(amountBase),
      amountBase: D(amountBase),
      currencyCode: 'USD',
      blendedRate: D(1),
      bankAccountId: null,
      bankNameSnap: null,
      fieldsSnap: null,
      proofPath: null,
      note: 'my own note',
    },
    BigInt(1),
    'merchant',
    existingId,
  );
  return { created, updated };
}

describe('balance snapshot stamped when a payment moves money (077)', () => {
  it('withdrawal: 1000 − 120 → before 1000, after 880 (new row)', async () => {
    const { created } = await commit('withdrawal', '1000.00', '120.00', null);
    expect(created[0].balanceBeforeBase).toEqual(D('1000.00'));
    expect(created[0].balanceAfterBase).toEqual(D('880.00'));
  });

  it('withdrawal approved from a pending request stamps the same snapshot', async () => {
    const { updated } = await commit('withdrawal', '1000.00', '120.00', BigInt(4));
    expect(updated[0].balanceBeforeBase).toEqual(D('1000.00'));
    expect(updated[0].balanceAfterBase).toEqual(D('880.00'));
    expect(updated[0].note).toBe('my own note');
  });

  it('invoice payment: owes 300, pays 100 → before −300, after −200', async () => {
    const { created } = await commit('invoice', '-300.00', '100.00', null);
    expect(created[0].balanceBeforeBase).toEqual(D('-300.00'));
    expect(created[0].balanceAfterBase).toEqual(D('-200.00'));
  });
});
