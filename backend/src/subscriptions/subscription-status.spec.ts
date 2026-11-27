import { Prisma } from '../prisma/catalog/generated';
import {
  addMonths,
  addPeriod,
  canMove,
  canPay,
  daysLeft,
  isOpen,
  nextExpiry,
  stageFor,
  toBase,
  type ChargeStatus,
} from './subscription-status';

const ALL: ChargeStatus[] = ['due', 'submitted', 'paid', 'rejected', 'void'];

describe('charge state machine', () => {
  const legal = new Set([
    'due>submitted', 'due>paid', 'due>void',
    'submitted>paid', 'submitted>rejected', 'submitted>void',
  ]);
  it('allows exactly the documented edges and refuses every other', () => {
    for (const a of ALL) for (const b of ALL) {
      expect(canMove(a, b)).toBe(legal.has(`${a}>${b}`));
    }
  });
  it('terminal states have no way out', () => {
    for (const t of ['paid', 'rejected', 'void'] as const) {
      for (const b of ALL) expect(canMove(t, b)).toBe(false);
    }
  });
  it('only due and submitted are open', () => {
    expect(ALL.filter(isOpen)).toEqual(['due', 'submitted']);
  });
});

describe('dates', () => {
  it('adds months with day clamping', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
  it('monthly / yearly; manual has no automatic length', () => {
    expect(addPeriod('2026-03-10', 'monthly')).toBe('2026-04-10');
    expect(addPeriod('2026-03-10', 'yearly')).toBe('2027-03-10');
    expect(() => addPeriod('2026-03-10', 'manual')).toThrow();
  });
  it('days left is signed', () => {
    expect(daysLeft('2026-11-30', '2026-11-24')).toBe(6);
    expect(daysLeft('2026-11-24', '2026-11-24')).toBe(0);
    expect(daysLeft('2026-11-20', '2026-11-24')).toBe(-4);
  });
  it('approval extends from max(old expiry, today)', () => {
    expect(nextExpiry('2026-12-01', '2026-11-24', 'monthly')).toBe('2027-01-01'); // not yet expired
    expect(nextExpiry('2026-11-01', '2026-11-24', 'monthly')).toBe('2026-12-24'); // lapsed: from today
    expect(nextExpiry('2026-11-24', '2026-11-24', 'yearly')).toBe('2027-11-24');
  });
});

describe('canPay / stageFor', () => {
  it('pay only when the open charge is due and expiry is within 7 days', () => {
    expect(canPay('due', 7)).toBe(true);
    expect(canPay('due', 8)).toBe(false);
    expect(canPay('due', -3)).toBe(true);
    expect(canPay('submitted', 2)).toBe(false);
    expect(canPay(null, 2)).toBe(false);
  });
  it('stages are monotonic as time passes', () => {
    const seq = [30, 8, 7, 4, 3, 1, 0, -1, -9].map(stageFor);
    expect(seq).toEqual([0, 0, 1, 1, 2, 2, 3, 4, 4]);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThanOrEqual(seq[i - 1]);
  });
});

describe('toBase', () => {
  const D = (v: string) => new Prisma.Decimal(v);
  it('half-up 2dp at the stored rate', () => {
    expect(toBase(D('100'), D('4')).toFixed(2)).toBe('25.00');
    expect(toBase(D('10'), D('3')).toFixed(2)).toBe('3.33');
    expect(toBase(D('10.05'), D('2')).toFixed(2)).toBe('5.03');
  });
  it('a zero rate is bad data: treated as already USD', () => {
    expect(toBase(D('9.99'), D('0')).toFixed(2)).toBe('9.99');
  });
});
