/**
 * Available Balance = the STORED balance (`wallet_rollup.withdrawn_base`), the
 * figure every withdrawal is checked against. After a reset the local-money
 * figure is converted at the rate of the rows SINCE it: rows a reset cancelled
 * (including old ones saved 1 SAR = 1 USD) must not move it.
 */
import { Prisma } from '../prisma/catalog/generated';
import { WalletService } from './wallet.service';

jest.mock('../cache/stamped', () => ({
  getOrLoadStamped: (
    _c: unknown,
    _k: unknown,
    _t: unknown,
    _s: unknown,
    load: () => unknown,
  ) => load(),
  nsStamp: () => undefined,
}));

const D = Prisma.Decimal;
const USER = 34n;

interface Row {
  id: bigint;
  userId: bigint;
  kind: string;
  status: string;
  grossSrc: Prisma.Decimal;
  grossBase: Prisma.Decimal;
  currencyCode: string | null;
  note: string | null;
  decidedBy: bigint | null;
  decidedAt: Date | null;
  createdAt: Date;
}

type Cond = { gt?: bigint | Date; not?: unknown };

function matches(row: Row, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, want]) => {
    const got = row[key as keyof Row];
    if (want !== null && typeof want === 'object') {
      const c = want as Cond;
      if ('gt' in c) return got !== null && (got as bigint) > (c.gt as bigint);
      if ('not' in c) return got !== c.not;
      throw new Error(`fake db: unsupported filter on ${key}`);
    }
    return got === want;
  });
}

let nextId = 1n;
function row(
  kind: string,
  src: number | string,
  base: number | string,
  extra: Partial<Row> = {},
): Row {
  const id = nextId++;
  return {
    id,
    userId: USER,
    kind,
    status: 'approved',
    grossSrc: new D(src),
    grossBase: new D(base),
    currencyCode: 'SAR',
    note: null,
    decidedBy: 1n,
    decidedAt: new Date(Number(id) * 1000),
    createdAt: new Date(Number(id) * 1000),
    ...extra,
  };
}
const reset = (amount: number | string): Row =>
  row('adjustment', amount, amount, { currencyCode: 'USD' });

/**
 * `balance` is the stored USD balance (`wallet_rollup.withdrawn_base`).
 * `paidCod` is the Total Orders card, in SAR at 3.75.
 */
async function overview(
  rows: Row[],
  balance: number | string,
  paidCod = 0,
  hold: string | null = null,
): Promise<Awaited<ReturnType<WalletService['overview']>>> {
  const walletTxn = {
    findFirst: ({
      where,
      orderBy,
    }: {
      where: Record<string, unknown>;
      orderBy: Record<string, 'desc'>;
    }) => {
      const key = Object.keys(orderBy)[0] as 'id' | 'decidedAt';
      const hit = rows
        .filter((r) => matches(r, where))
        .sort((a, b) => Number(b[key]) - Number(a[key]));
      return Promise.resolve(hit[0] ?? null);
    },
    groupBy: ({ where }: { where: Record<string, unknown> }) => {
      const groups = new Map<string, Row[]>();
      for (const r of rows.filter((x) => matches(x, where))) {
        const code = r.currencyCode as string;
        groups.set(code, [...(groups.get(code) ?? []), r]);
      }
      return Promise.resolve(
        [...groups].map(([currencyCode, list]) => ({
          currencyCode,
          _sum: {
            grossSrc: list.reduce((s, r) => s.add(r.grossSrc), new D(0)),
            grossBase: list.reduce((s, r) => s.add(r.grossBase), new D(0)),
          },
        })),
      );
    },
  };
  const db = {
    walletTxn,
    walletRollup: {
      findUnique: () =>
        Promise.resolve({
          withdrawnBase: new D(balance),
          pendingBase: new D(0),
          ver: 1n,
        }),
    },
    walletHold: {
      findUnique: () =>
        Promise.resolve(
          hold && {
            amountSrc: new D(hold),
            currencyCode: 'SAR',
            amountBase: new D(hold).div('3.75').toDecimalPlaces(2),
          },
        ),
    },
    order: {
      groupBy: () =>
        Promise.resolve(
          paidCod
            ? [
                {
                  currencyCode: 'SAR',
                  exchangeRate: new D('3.75'),
                  payment: 'paid',
                  _sum: { grandTotal: new D(paidCod) },
                },
              ]
            : [],
        ),
    },
  };
  const none = { base: new D(0), local: { amount: '0.00', currency: 'USD' } };
  const service = new WalletService(db as never, {} as never, {} as never);
  Object.assign(service, {
    lifetime: () => Promise.resolve({ withdrawals: none, fees: none }),
  });
  return service.overview({ id: USER, canViewAll: false });
}

async function card(
  rows: Row[],
  balance: number | string,
  paidCod = 0,
): Promise<string> {
  const o = await overview(rows, balance, paidCod);
  return `${o.withdrawnLocal} ${o.withdrawnCurrency}`;
}

/** Wallet #34 as it stood on 2026-12-20, before the last reset. */
const history = (): Row[] => [
  row('payout', '4469.75', '4469.75'),
  row('order', '154.50', '41.20', { status: 'rejected' }),
  row('adjustment', '-226.75', '-226.75', { currencyCode: 'USD' }),
  row('compensate', 120, 32),
  reset(-32),
  row('compensate', 10, '2.67'),
  row('compensate', 12, '3.20'),
];

describe('Available Balance after a wallet reset', () => {
  beforeEach(() => {
    nextId = 1n;
  });

  it('shows the 22 SAR that was added, not a rate blended with old rows', async () => {
    expect(await card(history(), '5.87')).toBe('22.00 SAR');
  });

  it('counts only from the LAST reset (the reproduction steps)', async () => {
    const rows = [...history(), reset('-5.87'), row('compensate', 22, '5.87')];
    expect(await card(rows, '5.87')).toBe('22.00 SAR');
  });

  it('applies deductions made after the reset', async () => {
    const rows = [
      row('payout', 1000, 1000),
      reset(-1000),
      row('compensate', 75, 20),
      row('deduct', -30, -8),
    ];
    expect(await card(rows, 12)).toBe('45.00 SAR');
  });

  it('falls back to USD when nothing local happened since the reset', async () => {
    expect(await card([row('payout', 1000, 1000), reset(-1000)], 5)).toBe(
      '5.00 USD',
    );
  });

  it('falls back to USD when the currencies since the reset are mixed', async () => {
    const rows = [
      reset(-1),
      row('compensate', 75, 20),
      row('compensate', 100, '27.25', { currencyCode: 'AED' }),
    ];
    expect(await card(rows, '47.25')).toBe('47.25 USD');
  });

  it('never invents a 1:1 rate when one side nets to zero', async () => {
    const rows = [
      reset(-1),
      row('compensate', 75, 20),
      row('deduct', -75, '-19.50'),
    ];
    expect(await card(rows, '0.50')).toBe('0.50 USD');
  });

  it('also cuts at a reset that only rejected held orders', async () => {
    const rows = [
      row('payout', 4469, 4469),
      row('order', 100, '26.67', {
        status: 'rejected',
        note: 'reset',
        decidedAt: new Date(2500),
      }),
      row('compensate', 75, 20),
    ];
    expect(await card(rows, 20)).toBe('75.00 SAR');
  });

  it("ignores another merchant's reset", async () => {
    const rows = [
      reset(-1),
      row('compensate', 75, 20),
      row('adjustment', -5, -5, { userId: 99n, currencyCode: 'USD' }),
    ];
    expect(await card(rows, 20)).toBe('75.00 SAR');
  });

  it('matches balance × rate over 500 random histories', async () => {
    let seed = 7;
    const rand = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    for (let i = 0; i < 500; i++) {
      nextId = 1n;
      const rows: Row[] = [];
      // Junk before the reset at any rate, several resets allowed.
      for (let j = rand(8); j > 0; j--) {
        rows.push(row('compensate', 1 + rand(5000), 1 + rand(5000)));
        if (rand(3) === 0) rows.push(reset(-1));
      }
      rows.push(reset(-1));
      let usd = 0;
      for (let j = 1 + rand(6); j > 0; j--) {
        const v = 1 + rand(900);
        usd += v;
        rows.push(row('compensate', new D(v).mul('3.75').toFixed(2), v));
      }
      expect(await card(rows, usd)).toBe(
        `${new D(usd).mul('3.75').toFixed(2)} SAR`,
      );
    }
  });
});

describe('Available Balance on a wallet that was never reset', () => {
  beforeEach(() => {
    nextId = 1n;
  });

  it('is the settled orders of a plain wallet', async () => {
    expect(await card([row('order', 7500, 2000)], 2000, 7500)).toBe(
      '7500.00 SAR',
    );
  });

  it('is zero once the merchant paid the invoice he owed (#683)', async () => {
    const rows = [row('order', -100, '-26.64'), row('payout', 100, '26.64')];
    const o = await overview(rows, 0, 100);
    expect(o.withdrawnBase).toBe('0.00');
    expect(o.isInvoice).toBe(false);
  });

  it('drops when an order payout is rejected (#368)', async () => {
    const rows = [
      row('order', '167.00', '44.53'),
      row('order', '71.00', '18.93', { status: 'rejected' }),
    ];
    // The order is still delivered + paid, so Total Orders still counts it.
    expect(await card(rows, '44.53', 238)).toBe('167.00 SAR');
  });

  it('follows an edited order payout', async () => {
    const rows = [
      row('order', 7500, 2000, { status: 'rejected' }),
      row('order', 6375, 1700),
    ];
    expect(await card(rows, 1700, 7500)).toBe('6375.00 SAR');
  });

  it('shows the same debt as the payable invoice, to the cent (#273)', async () => {
    const o = await overview([row('order', '-77.43', '-20.65')], '-20.65');
    expect(o.isInvoice).toBe(true);
    expect(`${o.invoiceAmount} ${o.invoiceCurrency}`).toBe('77.43 SAR');
  });
});

describe('Available Balance with a hold (143)', () => {
  beforeEach(() => {
    nextId = 1n;
  });

  it('is the balance minus the hold, and says what is held', async () => {
    const o = await overview([row('order', 7500, 2000)], 2000, 0, '1875');
    expect(`${o.withdrawnLocal} ${o.withdrawnCurrency}`).toBe('5625.00 SAR');
    expect(o.withdrawnBase).toBe('1500.00');
    expect(o.holdLocal).toBe('1875.00');
    expect(o.balanceLocal).toBe('7500.00');
  });

  it('works on a wallet that was reset', async () => {
    const rows = [
      row('payout', 1000, 1000),
      reset(-1000),
      row('compensate', 75, 20),
    ];
    const o = await overview(rows, 20, 0, '30');
    expect(`${o.withdrawnLocal} ${o.withdrawnCurrency}`).toBe('45.00 SAR');
    expect(o.withdrawnBase).toBe('12.00');
  });

  it('leaves an invoice alone', async () => {
    const o = await overview([row('order', -100, '-26.67')], '-26.67', 0, '30');
    expect(o.isInvoice).toBe(true);
    expect(`${o.invoiceAmount} ${o.invoiceCurrency}`).toBe('100.00 SAR');
  });
});
