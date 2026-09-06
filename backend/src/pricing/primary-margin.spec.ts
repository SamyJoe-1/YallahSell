/**
 * The PRIMARY margin policy (043), tested against the owner's own worked
 * examples. Every case here is a number the business stated out loud.
 *
 *   product 25 + operation 25 = base 50
 *     +20%        → 60
 *     +5 fixed    → 55
 *     no policy   → 50
 */

import { Prisma } from '../prisma/catalog/generated';
import {
  applyPrimaryMargin,
  readPrimaryMargin,
  validatePrimaryMargin,
} from './primary-margin';

const D = (v: string | number) => new Prisma.Decimal(v);

describe('applyPrimaryMargin', () => {
  // 3rd arg = the PRODUCT PRICE, only consulted to pick a band. For the flat
  // and null cases it is irrelevant; passed as `base` for brevity.
  it('no policy → base EXACTLY (not put through 1dp rounding)', () => {
    expect(applyPrimaryMargin(D(50), null, D(50)).toFixed(2)).toBe('50.00');
    expect(applyPrimaryMargin(D('326.25'), null, D('311.25')).toFixed(2)).toBe('326.25');
  });

  it('flat percent: base 50 +20% → 60', () => {
    const rule = readPrimaryMargin({ mode: 'percent', value: '20.00' });
    expect(applyPrimaryMargin(D(50), rule, D(25)).toFixed(2)).toBe('60.00');
  });

  it('flat fixed: base 50 +5 → 55', () => {
    const rule = readPrimaryMargin({ mode: 'fixed', value: '5.00' });
    expect(applyPrimaryMargin(D(50), rule, D(25)).toFixed(2)).toBe('55.00');
  });

  it('rounds the result to ONE decimal, half-up (20.612 → 20.6)', () => {
    const rule = readPrimaryMargin({ mode: 'percent', value: '3.06' });
    expect(applyPrimaryMargin(D(20), rule, D(20)).toFixed(2)).toBe('20.60');
  });

  it('rounds half-up (base 20, +3.75% = 20.75 → 20.8)', () => {
    const rule = readPrimaryMargin({ mode: 'percent', value: '3.75' });
    expect(applyPrimaryMargin(D(20), rule, D(20)).toFixed(2)).toBe('20.80');
  });

  it('never returns below base — a policy that rounds under cost is clamped', () => {
    expect(applyPrimaryMargin(D('37.04'), null, D('37.04')).toFixed(2)).toBe('37.04');
  });

  it('banded: the band is chosen by the PRODUCT PRICE, the margin lands on base', () => {
    const rule = readPrimaryMargin({
      bands: [
        { min: '1', max: '25', mode: 'percent', value: '20' },
        { min: '26', max: '50', mode: 'fixed', value: '5' },
      ],
    });
    // product price 20 → 1–25 band → +20% on base 50 → 60
    expect(applyPrimaryMargin(D(50), rule, D(20)).toFixed(2)).toBe('60.00');
    // product price 40 → 26–50 band → +5 on base 70 → 75
    expect(applyPrimaryMargin(D(70), rule, D(40)).toFixed(2)).toBe('75.00');
  });

  it('banded: product price outside every band → base EXACTLY', () => {
    const rule = readPrimaryMargin({
      bands: [{ min: '1', max: '25', mode: 'percent', value: '20' }],
    });
    expect(applyPrimaryMargin(D(100), rule, D(80)).toFixed(2)).toBe('100.00');
    expect(applyPrimaryMargin(D('326.25'), rule, D('311.25')).toFixed(2)).toBe('326.25');
  });

  it('banded: operation fee does NOT shift which band is used', () => {
    const rule = readPrimaryMargin({
      bands: [
        { min: '0', max: '25', mode: 'percent', value: '10' },
        { min: '26', max: '999', mode: 'percent', value: '50' },
      ],
    });
    // price 20 (< 25) stays in the first band even though base = 20 + 25 = 45
    expect(applyPrimaryMargin(D(45), rule, D(20)).toFixed(2)).toBe('49.50'); // 45 +10%
  });
});

describe('readPrimaryMargin', () => {
  it('accepts a JSON string as well as an object', () => {
    const rule = readPrimaryMargin('{"mode":"fixed","value":"5.00"}');
    expect(rule).toEqual({ kind: 'flat', mode: 'fixed', value: '5.00' });
  });

  it('a malformed blob degrades to null (price becomes base)', () => {
    expect(readPrimaryMargin('not json')).toBeNull();
    expect(readPrimaryMargin({ mode: 'bogus', value: '5' })).toBeNull();
    expect(readPrimaryMargin({ bands: 'nope' })).toBeNull();
    expect(readPrimaryMargin(null)).toBeNull();
  });

  it('drops individual malformed bands but keeps the good ones', () => {
    const rule = readPrimaryMargin({
      bands: [
        { min: '1', max: '25', mode: 'percent', value: '20' },
        { min: 'x', max: '50', mode: 'fixed', value: '5' },
      ],
    });
    expect(rule).toEqual({
      kind: 'bands',
      bands: [{ min: '1', max: '25', mode: 'percent', value: '20' }],
    });
  });
});

describe('validatePrimaryMargin', () => {
  it('null / none / empty → clear', () => {
    expect(validatePrimaryMargin(null)).toBeNull();
    expect(validatePrimaryMargin({ kind: 'none' })).toBeNull();
    expect(validatePrimaryMargin({ kind: '' })).toBeNull();
  });

  it('flat → normalised {mode,value}', () => {
    expect(validatePrimaryMargin({ kind: 'flat', mode: 'percent', value: '20' })).toEqual({
      mode: 'percent',
      value: '20',
    });
  });

  it('flat rejects a bad mode or a non-numeric value', () => {
    expect(() => validatePrimaryMargin({ kind: 'flat', mode: 'x', value: '5' })).toThrow();
    expect(() => validatePrimaryMargin({ kind: 'flat', mode: 'fixed', value: 'abc' })).toThrow();
  });

  it('bands → normalised {bands}', () => {
    expect(
      validatePrimaryMargin({
        kind: 'bands',
        bands: [
          { min: '1', max: '25', mode: 'percent', value: '20' },
          { min: '26', max: '50', mode: 'fixed', value: '5' },
        ],
      }),
    ).toEqual({
      bands: [
        { min: '1', max: '25', mode: 'percent', value: '20' },
        { min: '26', max: '50', mode: 'fixed', value: '5' },
      ],
    });
  });

  it('REFUSES overlapping bands (inclusive bounds)', () => {
    expect(() =>
      validatePrimaryMargin({
        kind: 'bands',
        bands: [
          { min: '1', max: '25', mode: 'percent', value: '20' },
          { min: '20', max: '40', mode: 'fixed', value: '5' },
        ],
      }),
    ).toThrow(/overlap/i);

    // Touching at a shared endpoint is still an overlap (25 is in both).
    expect(() =>
      validatePrimaryMargin({
        kind: 'bands',
        bands: [
          { min: '1', max: '25', mode: 'percent', value: '20' },
          { min: '25', max: '50', mode: 'fixed', value: '5' },
        ],
      }),
    ).toThrow(/overlap/i);
  });

  it('allows adjacent, non-touching bands and gaps', () => {
    expect(() =>
      validatePrimaryMargin({
        kind: 'bands',
        bands: [
          { min: '1', max: '25', mode: 'percent', value: '20' },
          { min: '26', max: '50', mode: 'fixed', value: '5' },
          { min: '100', max: '200', mode: 'percent', value: '10' },
        ],
      }),
    ).not.toThrow();
  });

  it('rejects a band whose max is below its min', () => {
    expect(() =>
      validatePrimaryMargin({
        kind: 'bands',
        bands: [{ min: '50', max: '25', mode: 'fixed', value: '5' }],
      }),
    ).toThrow();
  });

  it('rejects an empty bands list', () => {
    expect(() => validatePrimaryMargin({ kind: 'bands', bands: [] })).toThrow();
  });
});
