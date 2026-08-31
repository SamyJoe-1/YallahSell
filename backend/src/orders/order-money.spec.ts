/**
 * The money math, tested against the owner's own worked examples.
 *
 * These are not "does the function run" tests. Every case below is a number the
 * business stated out loud, and a regression in any one of them is money paid
 * to the wrong party.
 */

import { Prisma } from '../prisma/catalog/generated';
import {
  DROPSHIP_MARKUP_BP,
  markedUpUnitPrice,
  rollUp,
  settle,
  unitsBySku,
  type LineInput,
} from './order-money';

const D = (v: string | number) => new Prisma.Decimal(v);

describe('rollUp', () => {
  it('does not derive primaryTotal from the lines — the marketer declares it', () => {
    // Two primary lines costing 800 in total, but the marketer said the order
    // sells for 1000. The lines must NOT produce revenue of their own.
    const lines: LineInput[] = [
      { kind: 'primary', qty: 4, unitCost: D(100), unitPrice: null },
      { kind: 'primary', qty: 4, unitCost: D(100), unitPrice: null },
    ];
    const t = rollUp(lines, D(1000));
    expect(t.primaryCostTotal.toFixed(2)).toBe('800.00');
    expect(t.liftTotal.toFixed(2)).toBe('0.00');
    expect(t.grandTotal.toFixed(2)).toBe('1000.00');
  });

  it('counts up-sell and cross-sell revenue as lift, not as primary', () => {
    const lines: LineInput[] = [
      { kind: 'primary', qty: 8, unitCost: D(100), unitPrice: null },
      { kind: 'up_sell', qty: 2, unitCost: D(100), unitPrice: D(60) },
      { kind: 'cross_sell', qty: 1, unitCost: D(50), unitPrice: D(80) },
    ];
    const t = rollUp(lines, D(1000));
    expect(t.liftTotal.toFixed(2)).toBe('200.00'); // 2×60 + 1×80
    expect(t.liftCostTotal.toFixed(2)).toBe('250.00'); // 2×100 + 1×50
    expect(t.grandTotal.toFixed(2)).toBe('1200.00');
  });

  it('gives a free gift zero revenue but a real cost', () => {
    const lines: LineInput[] = [
      { kind: 'free_gift', qty: 1, unitCost: D(10), unitPrice: D(0) },
    ];
    const t = rollUp(lines, D(1000));
    expect(t.liftTotal.toFixed(2)).toBe('0.00');
    expect(t.freeGiftCost.toFixed(2)).toBe('10.00');
    expect(t.grandTotal.toFixed(2)).toBe('1000.00');
  });
});

describe('settle — the owner’s worked example', () => {
  it('1000 sold, 800 cost, 25 fee → 175 net profit', () => {
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
      liftSplitBp: 5000,
    });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('175.00');
    expect(s.payout.toFixed(2)).toBe('175.00');
  });

  it('splits lift profit 50/50 and leaves no cent unallocated', () => {
    // Lift profit of 60 → 30 to each side.
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      liftTotal: D(200),
      liftCostTotal: D(140),
      freeGiftCost: D(0),
      liftSplitBp: 5000,
    });
    expect(s.marketerLiftNet.toFixed(2)).toBe('30.00');
    expect(s.companyLiftNet.toFixed(2)).toBe('30.00');
    expect(s.payout.toFixed(2)).toBe('205.00'); // 175 + 30
  });

  it('company share is a REMAINDER, so an odd cent cannot vanish', () => {
    // Lift profit 0.01 at 50/50. Two independent roundings would give
    // 0.01 + 0.01 = 0.02 out of 0.01, inventing a cent.
    const s = settle({
      primaryTotal: D(0),
      primaryCostTotal: D(0),
      deliveryFee: D(0),
      rtoFee: D(0),
      liftTotal: D('0.01'),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
      liftSplitBp: 5000,
    });
    const total = s.marketerLiftNet.add(s.companyLiftNet);
    expect(total.toFixed(2)).toBe('0.01');
  });
});

describe('settle — the free gift rules', () => {
  it('deducts the gift from the marketer’s HALF of the lift, after the split', () => {
    // Owner's example: he was going to get 30, the gift cost 10, he gets 20 —
    // and the company keeps its own 30 untouched.
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      liftTotal: D(200),
      liftCostTotal: D(140),
      freeGiftCost: D(10),
      liftSplitBp: 5000,
    });
    expect(s.marketerLiftNet.toFixed(2)).toBe('20.00');
    expect(s.companyLiftNet.toFixed(2)).toBe('30.00');
  });

  it('NEVER lets a gift eat into the original profit — it floors at zero', () => {
    // Gift of 500 against a marketer lift of 30. The original 175 is untouchable.
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      liftTotal: D(200),
      liftCostTotal: D(140),
      freeGiftCost: D(500),
      liftSplitBp: 5000,
    });
    expect(s.marketerLiftNet.toFixed(2)).toBe('0.00');
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('175.00');
    expect(s.payout.toFixed(2)).toBe('175.00');
    // The overflow is the company's to absorb, and it is reported, not hidden.
    expect(s.giftOverflow.toFixed(2)).toBe('470.00');
  });
});

describe('settle — losses are reported, not clamped', () => {
  it('lets primaryNet go negative when the declared price is below cost', () => {
    const s = settle({
      primaryTotal: D(500),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
      liftSplitBp: 5000,
    });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('-325.00');
    expect(s.payout.toFixed(2)).toBe('-325.00');
  });
});

describe('settle — the RTO fee (returned drop-shipping)', () => {
  it('subtracts the RTO fee from primaryNet exactly like a delivery fee', () => {
    // A returned order: no delivery fee applied, the RTO fee is what bites.
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(0),
      rtoFee: D(25),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
      liftSplitBp: 5000,
    });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('175.00');
    expect(s.payout.toFixed(2)).toBe('175.00');
  });

  it('delivery and RTO are additive when both are passed (never happens in practice, but the math must not double-count silently)', () => {
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(15),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
      liftSplitBp: 5000,
    });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('160.00'); // 200 − 25 − 15
  });
});

describe('markedUpUnitPrice', () => {
  it('marks an up-sell UP by 40% — not down', () => {
    expect(
      markedUpUnitPrice(D(100), DROPSHIP_MARKUP_BP.up_sell).toFixed(2),
    ).toBe('140.00');
  });

  it('applies the identical rate to a cross-sell', () => {
    expect(
      markedUpUnitPrice(D(100), DROPSHIP_MARKUP_BP.cross_sell).toFixed(2),
    ).toBe('140.00');
  });

  it('leaves the price alone at rate 0 — the wholesale / override case', () => {
    expect(markedUpUnitPrice(D('12.10'), 0).toFixed(2)).toBe('12.10');
  });

  it('does not drift on a price that has no exact binary representation', () => {
    // 12.10 is the classic double-precision casualty: 12.10 × 1.4 = 16.94,
    // which a float renders as 16.939999999999998.
    expect(markedUpUnitPrice(D('12.10'), 4000).toFixed(2)).toBe('16.94');
  });
});

describe('unitsBySku', () => {
  it('sums every kind of line for one SKU — 4 primary + 12 up-sell = 16', () => {
    const units = unitsBySku([
      { skuId: 1n, qty: 4 },
      { skuId: 1n, qty: 12 },
      { skuId: 2n, qty: 3 },
    ]);
    expect(units.get(1n)).toBe(16);
    expect(units.get(2n)).toBe(3);
  });
});
