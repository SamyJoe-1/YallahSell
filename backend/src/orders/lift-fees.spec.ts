import { Prisma } from '../prisma/catalog/generated';
import {
  accruedLiftFeeLines,
  liftRatesOf,
  pickDropProfileId,
  projectLiftFeeLines,
  sumLiftFeeLines,
} from './lift-fees';

const D = (v: string | number) => new Prisma.Decimal(v);

describe('lift-fees — the per-unit up/cross-sell fee of a drop-shipping order', () => {
  const rates = liftRatesOf({ call_center: { 'order.upsell': '8', 'order.crosssell': '6' } });

  it('reads both rates from the profile document, null when absent', () => {
    expect(rates).toEqual({ upsell: '8', crosssell: '6' });
    expect(liftRatesOf({ call_center: {} })).toEqual({ upsell: null, crosssell: null });
    expect(liftRatesOf(null)).toEqual({ upsell: null, crosssell: null });
  });

  it('projects rate × units, per fee, skipping a fee with no units', () => {
    const lines = projectLiftFeeLines(rates, { upsell: 3, crosssell: 0 });
    expect(lines).toHaveLength(1);
    expect(lines[0].amount).toBe('24.00');
    expect(lines[0].label).toBe('Up-sell (8.00 × 3 pcs)');
    expect(sumLiftFeeLines(lines).toFixed(2)).toBe('24.00');
  });

  it('labels an accrued row with its per-item rate', () => {
    const lines = accruedLiftFeeLines([{ feeKey: 'order.upsell', amount: D('8.00') }], {
      upsell: 1,
      crosssell: 0,
    });
    expect(lines[0].label).toBe('Up-sell (8.00 × 1 pcs)');
  });

  it('picks the integration-pinned profile first, else the country’s public one, lowest id', () => {
    const ps = [
      { id: 5, countryId: 1, public: false },
      { id: 3, countryId: 1, public: true },
      { id: 2, countryId: 1, public: true },
      { id: 9, countryId: 2, public: true },
    ];
    expect(pickDropProfileId(ps, 1, 77)).toBe(77);
    expect(pickDropProfileId(ps, 1, null)).toBe(2);
    expect(pickDropProfileId(ps, 3, null)).toBeNull();
  });
});
