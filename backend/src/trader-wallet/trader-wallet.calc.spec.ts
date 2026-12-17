import { Prisma } from '../prisma/catalog/generated';
import {
  buildCredits,
  resolveTrader,
  walletMoney,
  withdrawalBase,
  type BalanceGroup,
  type DueLine,
} from './trader-wallet.calc';

const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);

const line = (over: Partial<DueLine> = {}): DueLine => ({
  itemId: 1n,
  skuId: 11n,
  productId: 5,
  kind: 'primary',
  qty: 1,
  dueTraderId: null,
  skuTraderId: null,
  amount: D('10'),
  currencyCode: 'SAR',
  ...over,
});
const RATES: Record<string, Prisma.Decimal> = {
  USD: D(1),
  SAR: D('3.75'),
  KWD: D('0.307'),
};
const rateOf = (c: string): Prisma.Decimal | null => RATES[c] ?? null;

const group = (
  currencyCode: string,
  due: [string, string],
  withdrawn: [string, string] = ['0', '0'],
  manual: [string, string] = ['0', '0'],
): BalanceGroup => ({
  currencyCode,
  dueSrc: D(due[0]),
  dueBase: D(due[1]),
  withdrawnSrc: D(withdrawn[0]),
  withdrawnBase: D(withdrawn[1]),
  manualSrc: D(manual[0]),
  manualBase: D(manual[1]),
});

describe('resolveTrader', () => {
  it('pays the trader saved with the amount, however many are linked', () => {
    expect(resolveTrader([3, 4], 3, null)).toBe(3);
    expect(resolveTrader([3, 4, 5], 3, 4)).toBe(3);
  });
  it('pays the only linked trader when the saved one left the product', () => {
    expect(resolveTrader([3], null, null)).toBe(3);
    expect(resolveTrader([3], 8, 9)).toBe(3);
  });
  it('lets the SKU decide between several when none is saved', () => {
    expect(resolveTrader([3, 4], null, 4)).toBe(4);
  });
  it('pays nobody when there is no trader or no clear one', () => {
    expect(resolveTrader([], 4, 4)).toBeNull();
    expect(resolveTrader([3, 4], null, null)).toBeNull();
    expect(resolveTrader([3, 4], 8, 9)).toBeNull();
  });
});

describe('buildCredits', () => {
  it('pays per piece: 3 pieces at 10 SAR are 30 SAR', () => {
    const { credits } = buildCredits(
      [line({ qty: 3 })],
      new Map([[5, [3]]]),
      rateOf,
    );
    expect(credits).toHaveLength(1);
    expect(credits[0].grossSrc.toFixed(2)).toBe('30.00');
    expect(credits[0].grossBase.toFixed(2)).toBe('8.00');
    expect(credits[0].qty).toBe(3);
  });

  it('converts a currency worth more than a dollar', () => {
    const { credits } = buildCredits(
      [line({ qty: 2, amount: D('1.25'), currencyCode: 'KWD' })],
      new Map([[5, [3]]]),
      rateOf,
    );
    expect(credits[0].grossBase.toFixed(2)).toBe('8.14'); // 2.50 / 0.307
  });

  it('groups by trader and currency, and converts the total only once', () => {
    const { credits } = buildCredits(
      [
        line({ itemId: 1n, amount: D('0.05') }),
        line({ itemId: 2n, amount: D('0.05') }),
        line({ itemId: 3n, amount: D('0.05') }),
        line({ itemId: 4n, currencyCode: 'USD', amount: D(2) }),
        line({ itemId: 5n, productId: 6 }),
      ],
      new Map([
        [5, [3]],
        [6, [4]],
      ]),
      rateOf,
    );
    expect(
      credits.map((c) => [
        c.traderId,
        c.currencyCode,
        c.grossSrc.toFixed(2),
        c.grossBase.toFixed(2),
        c.lines.length,
      ]),
    ).toEqual([
      // 0.15 / 3.75 = 0.04; three rounded lines would have made 0.03
      [3, 'SAR', '0.15', '0.04', 3],
      [3, 'USD', '2.00', '2.00', 1],
      [4, 'SAR', '10.00', '2.67', 1],
    ]);
  });

  it('sends nothing without a trader, and reports a missing rate', () => {
    const none = buildCredits([line()], new Map(), rateOf);
    expect(none.credits).toEqual([]);
    expect(none.skipped).toEqual([]);
    const noRate = buildCredits(
      [line({ currencyCode: 'XXX' })],
      new Map([[5, [3]]]),
      rateOf,
    );
    expect(noRate.credits).toEqual([]);
    expect(noRate.skipped).toHaveLength(1);
  });
});

describe('walletMoney', () => {
  it('stays in the local currency while there is only one', () => {
    const m = walletMoney([group('SAR', ['100', '26.67'], ['40', '10.67'])]);
    expect(m.currencyCode).toBe('SAR');
    expect(m.available.src.toFixed(2)).toBe('60.00');
    expect(m.available.base.toFixed(2)).toBe('16.00');
  });
  it('adds manual money to the available balance only, below zero if need be', () => {
    const m = walletMoney([
      group('SAR', ['100', '26.67'], ['40', '10.67'], ['-75', '-20']),
    ]);
    expect(m.due.src.toFixed(2)).toBe('100.00');
    expect(m.withdrawn.src.toFixed(2)).toBe('40.00');
    expect(m.available.src.toFixed(2)).toBe('-15.00');
    expect(m.available.base.toFixed(2)).toBe('-4.00');
  });
  it('counts a wallet that only holds manual money', () => {
    const m = walletMoney([
      group('KWD', ['0', '0'], ['0', '0'], ['3.07', '10']),
    ]);
    expect([m.currencyCode, m.available.src.toFixed(2)]).toEqual([
      'KWD',
      '3.07',
    ]);
  });
  it('switches to USD when currencies mix', () => {
    const m = walletMoney([
      group('SAR', ['100', '26.67']),
      group('KWD', ['2.5', '8.14']),
    ]);
    expect(m.currencyCode).toBe('USD');
    expect(m.due.src.toFixed(2)).toBe('34.81');
  });
  it('ignores a currency that was entirely refunded', () => {
    const m = walletMoney([
      group('SAR', ['100', '26.67']),
      group('KWD', ['0', '0']),
    ]);
    expect(m.currencyCode).toBe('SAR');
  });
  it('is zero, in the fallback currency, when empty', () => {
    const m = walletMoney([], 'SAR');
    expect([m.currencyCode, m.available.src.toFixed(2)]).toEqual([
      'SAR',
      '0.00',
    ]);
  });
});

describe('withdrawalBase', () => {
  const available = { src: D('100'), base: D('26.63') };
  it('takes the exact USD balance when everything is withdrawn', () => {
    expect(withdrawalBase(D('100'), available).toFixed(2)).toBe('26.63');
  });
  it('takes a proportional share otherwise', () => {
    expect(withdrawalBase(D('50'), available).toFixed(2)).toBe('13.32');
  });
  it('never takes more USD than there is, nor a negative amount', () => {
    expect(
      withdrawalBase(D('99.99'), { src: D(100), base: D('0.01') }).lte(
        D('0.01'),
      ),
    ).toBe(true);
    expect(
      withdrawalBase(D('1'), { src: D(2), base: D('-3') }).toFixed(2),
    ).toBe('0.00');
  });
});
