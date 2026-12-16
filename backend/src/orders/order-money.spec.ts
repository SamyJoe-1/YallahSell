/**
 * The money math, tested against the owner's own worked examples.
 *
 * These are not "does the function run" tests. Every case below is a number the
 * business stated out loud, and a regression in any one of them is money paid
 * to the wrong party.
 */

import { Prisma } from '../prisma/catalog/generated';
import {
  applyFinalPrice,
  rollUp,
  settle,
  unitsBySku,
  type LineInput,
} from './order-money';
import { SellRulesService } from '../pricing/sell-rules.service';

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
      callcenterFee: D(0),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
    });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('175.00');
    expect(s.payout.toFixed(2)).toBe('175.00');
  });

  it('gives the merchant ALL the lift profit — no split, no company share', () => {
    // Lift profit of 60 → 60 to the merchant, 0 to the company. Our cut is the
    // fee profile's per-unit fee, settled as a normal fee.
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      callcenterFee: D(0),
      liftTotal: D(200),
      liftCostTotal: D(140),
      freeGiftCost: D(0),
    });
    expect(s.marketerLiftNet.toFixed(2)).toBe('60.00');
    expect(s.companyLiftNet.toFixed(2)).toBe('0.00');
    expect(s.payout.toFixed(2)).toBe('235.00'); // 175 + 60
  });
});

describe('settle — the free gift rules', () => {
  it('deducts the gift from the merchant’s lift profit', () => {
    // He was going to get 60, the gift cost 10, he gets 50.
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      callcenterFee: D(0),
      liftTotal: D(200),
      liftCostTotal: D(140),
      freeGiftCost: D(10),
    });
    expect(s.marketerLiftNet.toFixed(2)).toBe('50.00');
    expect(s.companyLiftNet.toFixed(2)).toBe('0.00');
  });

  it('NEVER lets a gift eat into the original profit — it floors at zero', () => {
    // Gift of 500 against a lift profit of 60. The original 175 is untouchable.
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      callcenterFee: D(0),
      liftTotal: D(200),
      liftCostTotal: D(140),
      freeGiftCost: D(500),
    });
    expect(s.marketerLiftNet.toFixed(2)).toBe('0.00');
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('175.00');
    expect(s.payout.toFixed(2)).toBe('175.00');
    // The overflow is the company's to absorb, and it is reported, not hidden.
    expect(s.giftOverflow.toFixed(2)).toBe('440.00');
  });
});

describe('settle — losses are reported, not clamped', () => {
  it('lets primaryNet go negative when the declared price is below cost', () => {
    const s = settle({
      primaryTotal: D(500),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      callcenterFee: D(0),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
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
      callcenterFee: D(0),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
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
      callcenterFee: D(0),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
    });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('160.00'); // 200 − 25 − 15
  });
});

describe('settle — the call-center fee (delivered drop-shipping)', () => {
  it('subtracts the call-center fee from primaryNet ALONGSIDE the delivery fee', () => {
    // Owner: a delivered drop-shipping order pays the delivery leg AND the
    // call-center leg that confirmed it. 200 gross − 25 delivery − 8 callcentre.
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      callcenterFee: D(8),
      liftTotal: D(0),
      liftCostTotal: D(0),
      freeGiftCost: D(0),
    });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('167.00');
    expect(s.payout.toFixed(2)).toBe('167.00');
  });

  it('is independent of the lift — it bites primaryNet, not the lift', () => {
    const s = settle({
      primaryTotal: D(1000),
      primaryCostTotal: D(800),
      deliveryFee: D(25),
      rtoFee: D(0),
      callcenterFee: D(8),
      liftTotal: D(200),
      liftCostTotal: D(140),
      freeGiftCost: D(0),
    });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('167.00');
    expect(s.marketerLiftNet.toFixed(2)).toBe('60.00');
    expect(s.payout.toFixed(2)).toBe('227.00'); // 167 + 60
  });
});

describe('SellRulesService.derive — the flat amounts that replaced the 40%', () => {
  const rules = { merchantProfit: '8.00', systemFee: '5.00', autoUplift: '23.00' };

  it('floors at cost + merchant profit + system fee, whatever the cost is', () => {
    // The point of 035: the SAME 13 on a cheap item and an expensive one,
    // because the work being paid for is the same. Under the old 40% these
    // two would have differed by a factor of a hundred.
    expect(SellRulesService.derive(rules, D(100)).floor!.toFixed(2)).toBe('113.00');
    expect(SellRulesService.derive(rules, D(10000)).floor!.toFixed(2)).toBe('10013.00');
  });

  it('auto-fills at cost + the uplift', () => {
    expect(SellRulesService.derive(rules, D(100)).autoFill!.toFixed(2)).toBe('123.00');
  });

  it('refuses a floor when only HALF the split is configured', () => {
    // Treating the missing half as zero would produce a floor that is quietly
    // too low — the exact silent under-pricing the nullable columns exist to
    // prevent.
    const half = { merchantProfit: '8.00', systemFee: null, autoUplift: '23.00' };
    expect(SellRulesService.derive(half, D(100)).floor).toBeNull();
    expect(SellRulesService.derive(half, D(100)).autoFill!.toFixed(2)).toBe('123.00');
  });

  it('returns nulls, never zeros, for an unconfigured country', () => {
    const b = SellRulesService.derive(undefined, D(100));
    expect(b.floor).toBeNull();
    expect(b.autoFill).toBeNull();
  });

  it('does not drift on a cost with no exact binary representation', () => {
    expect(
      SellRulesService.derive({ ...rules, autoUplift: '0.10' }, D('12.20')).autoFill!.toFixed(2),
    ).toBe('12.30');
  });
});

describe('SellRulesService.derivePrimary — the PRIMARY policy (043)', () => {
  // owner's worked example: product 25 + operation 25 = base 50
  const opOnly = {
    merchantProfit: null,
    systemFee: null,
    autoUplift: null,
    operationFee: '25.00',
    primaryMargin: null as unknown,
  };

  it('no policy → floor and auto both = cost + operation', () => {
    const b = SellRulesService.derivePrimary(opOnly, D(25));
    expect(b.floor!.toFixed(2)).toBe('50.00');
    expect(b.auto!.toFixed(2)).toBe('50.00');
  });

  it('flat +20% → 60; floor stays at 50', () => {
    const b = SellRulesService.derivePrimary(
      { ...opOnly, primaryMargin: { mode: 'percent', value: '20' } },
      D(25),
    );
    expect(b.floor!.toFixed(2)).toBe('50.00');
    expect(b.auto!.toFixed(2)).toBe('60.00');
  });

  it('flat +5 fixed → 55', () => {
    const b = SellRulesService.derivePrimary(
      { ...opOnly, primaryMargin: { mode: 'fixed', value: '5' } },
      D(25),
    );
    expect(b.auto!.toFixed(2)).toBe('55.00');
  });

  it('banded: the band is picked by PRODUCT PRICE (25 → 1–25 band), margin on base 50', () => {
    const rule = {
      bands: [
        { min: '1', max: '25', mode: 'percent', value: '20' },
        { min: '26', max: '50', mode: 'fixed', value: '5' },
      ],
    };
    // product price 25 → 1–25 band → +20% on base (25 + 25) → 60
    expect(
      SellRulesService.derivePrimary({ ...opOnly, primaryMargin: rule }, D(25)).auto!.toFixed(2),
    ).toBe('60.00');
    // product price 30 → 26–50 band → +5 on base (30 + 25 = 55) → 60
    expect(
      SellRulesService.derivePrimary({ ...opOnly, primaryMargin: rule }, D(30)).auto!.toFixed(2),
    ).toBe('60.00');
  });

  it('no country_fees row (operationFee null) → refused, nulls not zeros', () => {
    const b = SellRulesService.derivePrimary(
      { ...opOnly, operationFee: null },
      D(25),
    );
    expect(b.floor).toBeNull();
    expect(b.auto).toBeNull();
  });

  it('does not consult the up-sell amounts', () => {
    const b = SellRulesService.derivePrimary(
      { merchantProfit: '999', systemFee: '999', autoUplift: '999', operationFee: '25.00', primaryMargin: null },
      D(25),
    );
    expect(b.auto!.toFixed(2)).toBe('50.00');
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

describe('117 — deduct product cost switch', () => {
  const lines: LineInput[] = [
    { kind: 'primary', qty: 2, unitCost: D(100), unitPrice: null },
    { kind: 'up_sell', qty: 1, unitCost: D(30), unitPrice: D(80) },
    { kind: 'free_gift', qty: 1, unitCost: D(10), unitPrice: D(0) },
  ];
  const fees = { rtoFee: D(0), callcenterFee: D(0), deliveryFee: D(25) };

  it('ON (default): COD − fees − product cost', () => {
    const t = rollUp(lines, D(500));
    const s = settle({ primaryTotal: D(500), ...fees, ...t });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('275.00'); // 500 − 200 − 25
  });

  it('OFF: the three cost totals are 0 and the profit is COD − fees', () => {
    const t = rollUp(lines, D(500), false);
    expect(t.primaryCostTotal.toFixed(2)).toBe('0.00');
    expect(t.liftCostTotal.toFixed(2)).toBe('0.00');
    expect(t.freeGiftCost.toFixed(2)).toBe('0.00');
    // revenue is untouched
    expect(t.liftTotal.toFixed(2)).toBe('80.00');
    const s = settle({ primaryTotal: D(500), ...fees, ...t });
    expect(s.marketerPrimaryNet.toFixed(2)).toBe('475.00'); // 500 − 25
    expect(s.marketerLiftNet.toFixed(2)).toBe('80.00');
  });
});

describe('applyFinalPrice — the final price is the order value, for every order type', () => {
  const totals = rollUp(
    [{ kind: 'up_sell', qty: 1, unitCost: new Prisma.Decimal(10), unitPrice: new Prisma.Decimal('39.01') }],
    new Prisma.Decimal(219),
  );

  it('a final price lowered to the primary wipes the lift (219 + 39.01 → 219)', () => {
    const t = applyFinalPrice(totals, new Prisma.Decimal(219), new Prisma.Decimal(219));
    expect(t.grandTotal.toFixed(2)).toBe('219.00');
    expect(t.liftTotal.toFixed(2)).toBe('0.00');
    expect(t.liftCostTotal.toFixed(2)).toBe('10.00');
  });

  it('a final price above the lines is booked as lift', () => {
    const t = applyFinalPrice(totals, new Prisma.Decimal(219), new Prisma.Decimal(300));
    expect(t.liftTotal.toFixed(2)).toBe('81.00');
    expect(t.grandTotal.toFixed(2)).toBe('300.00');
  });

  it('no final price leaves the line totals alone', () => {
    expect(applyFinalPrice(totals, new Prisma.Decimal(219), null)).toBe(totals);
  });
});
