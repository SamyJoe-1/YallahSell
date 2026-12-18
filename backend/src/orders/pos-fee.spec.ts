import { Prisma } from '../prisma/catalog/generated';
import {
  posFeeAmount,
  posFeeApplies,
  posFeeAppliesWhenOpen,
  posFeePercent,
} from './pos-fee';

const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);

describe('posFeePercent', () => {
  it.each([
    [undefined, '0'],
    ['', '0'],
    ['0', '0'],
    ['abc', '0'],
    ['-1', '0'],
    ['101', '0'],
    ['1.5', '1.5'],
    [' 2 ', '2'],
    ['2.5%', '2.5'],
    ['100', '100'],
  ])('%p → %s', (raw, want) => {
    expect(posFeePercent(raw as string | undefined).toString()).toBe(want);
  });
});

describe('posFeeAmount', () => {
  it('rounds half-up once, to 2dp', () => {
    expect(posFeeAmount(D('100'), D('2.5')).toFixed(2)).toBe('2.50');
    expect(posFeeAmount(D('99.99'), D('1.5')).toFixed(2)).toBe('1.50'); // 1.49985
    expect(posFeeAmount(D('10.10'), D('2.5')).toFixed(2)).toBe('0.25'); // 0.2525
    expect(posFeeAmount(D('10.20'), D('2.5')).toFixed(2)).toBe('0.26'); // 0.255 → up
  });
  it('is 0 for a 0 percent, a 0 or negative base', () => {
    expect(posFeeAmount(D('100'), D('0')).isZero()).toBe(true);
    expect(posFeeAmount(D('0'), D('3')).isZero()).toBe(true);
    expect(posFeeAmount(D('-5'), D('3')).isZero()).toBe(true);
  });
});

describe('posFeeApplies', () => {
  const base = {
    status: 'delivered' as const,
    financeManaged: true,
    
  };
  it('charges drop-shipping, logistic and full-operation', () => {
    for (const type of ['drop_shipping', 'logistic', 'full_operation'] as const) {
      expect(posFeeApplies({ ...base, type })).toBe(true);
    }
  });
  it('never charges call-center', () => {
    expect(posFeeApplies({ ...base, type: 'call_center' })).toBe(false);
  });
  it('never charges a private drop profile that runs the call-center phase alone', () => {
    expect(
      posFeeApplies({ ...base, type: 'drop_shipping', callCenterOn: true, logisticOn: false }),
    ).toBe(false);
    expect(
      posFeeApplies({ ...base, type: 'drop_shipping', callCenterOn: false, logisticOn: true }),
    ).toBe(true);
  });
  it('is NOT exempted by fee-free or by an agency payer (extra fields are ignored)', () => {
    const extra = { ...base, feeFree: true, feePayerId: 7n } as typeof base;
    for (const type of ['drop_shipping', 'logistic', 'full_operation'] as const) {
      expect(posFeeApplies({ ...extra, type })).toBe(true);
    }
  });
  it('skips Payment OFF and every status but delivered', () => {
    expect(posFeeApplies({ ...base, type: 'logistic', financeManaged: false })).toBe(false);
    for (const status of ['returned', 'dip', 'wfd', 'cancelled'] as const) {
      expect(posFeeApplies({ ...base, type: 'logistic', status })).toBe(false);
    }
  });
  it('the open-order variant ignores status only', () => {
    expect(
      posFeeAppliesWhenOpen({ type: 'logistic', financeManaged: true, }),
    ).toBe(true);
    expect(
      posFeeAppliesWhenOpen({ type: 'call_center', financeManaged: true, }),
    ).toBe(false);
  });
});
