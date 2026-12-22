/** Wallet hold (143): what is shown and what can be withdrawn are one figure. */
import { Prisma } from '../prisma/catalog/generated';
import { afterHold, withdrawCap, type WalletHoldRow } from './wallet-hold';

const D = Prisma.Decimal;
const SAR = { currency: 'SAR', blendedRate: new D('3.75') };
const USD = { currency: 'USD', blendedRate: new D(1) };
const hold = (src: string, code = 'SAR', base = '0'): WalletHoldRow => ({
  amountSrc: new D(src),
  currencyCode: code,
  amountBase: new D(base),
});
const sar = (src: string, base: string) => ({
  src: new D(src),
  base: new D(base),
  currency: 'SAR',
});
const text = (v: ReturnType<typeof afterHold>): string =>
  `${v.src.toFixed(2)} / ${v.base.toFixed(2)} / ${v.holdSrc?.toFixed(2) ?? '-'}`;

describe('afterHold', () => {
  it('changes nothing without a hold', () => {
    expect(text(afterHold(sar('7500', '2000'), null, SAR))).toBe(
      '7500.00 / 2000.00 / -',
    );
  });

  it('takes the hold off both figures', () => {
    expect(text(afterHold(sar('7500', '2000'), hold('1875'), SAR))).toBe(
      '5625.00 / 1500.00 / 1875.00',
    );
  });

  it('never goes below zero, and still reports the hold that was set', () => {
    expect(text(afterHold(sar('100', '26.67'), hold('500'), SAR))).toBe(
      '0.00 / 0.00 / 500.00',
    );
  });

  it('does not make a debt bigger', () => {
    expect(text(afterHold(sar('-100', '-26.67'), hold('500'), SAR))).toBe(
      '-100.00 / -26.67 / 500.00',
    );
  });

  it('uses the frozen USD value once the wallet is no longer in that currency', () => {
    const usd = { src: new D(200), base: new D(200), currency: 'USD' };
    expect(text(afterHold(usd, hold('375', 'SAR', '100'), USD))).toBe(
      '100.00 / 100.00 / 100.00',
    );
  });
});

describe('withdrawCap', () => {
  it('is the balance when there is no hold', () => {
    expect(withdrawCap(new D(2000), null, SAR).toFixed(2)).toBe('2000.00');
  });

  it('lets an edit keep a payment that went out before the hold', () => {
    // 2000 already paid, 500 left and all of it held.
    const cap = withdrawCap(new D(2500), hold('1875'), SAR, new D(2000));
    expect(cap.toFixed(2)).toBe('2000.00');
    // The balance fell to 450 meanwhile: keeping the 2000 is still allowed.
    expect(
      withdrawCap(new D(2450), hold('1875'), SAR, new D(2000)).toFixed(2),
    ).toBe('2000.00');
    // …but never more than the wallet really has.
    expect(
      withdrawCap(new D(1500), hold('1875'), SAR, new D(2000)).toFixed(2),
    ).toBe('1500.00');
  });

  it('always lets him draw exactly the amount he is shown', () => {
    // The dialog sends the local figure; the server turns it into USD at the
    // wallet's rate and accepts a cent of rounding.
    let seed = 11;
    const rand = (n: number): number =>
      (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 5000; i++) {
      const base = new D(1 + rand(5_000_000)).div(100);
      const src = base
        .mul(new D(2000 + rand(4000)).div(1000))
        .toDecimalPlaces(2);
      const rate = { currency: 'SAR', blendedRate: src.div(base) };
      const h = hold(src.mul(rand(100)).div(100).add('0.01').toFixed(2));
      const view = afterHold({ src, base, currency: 'SAR' }, h, rate);
      if (view.src.isZero()) continue;
      const sent = view.src.div(rate.blendedRate).toDecimalPlaces(2);
      const cap = withdrawCap(base, h, rate);
      expect(sent.sub(cap).lte('0.01')).toBe(true);
      expect(view.src.add(h.amountSrc).equals(src)).toBe(true);
    }
  });
});
