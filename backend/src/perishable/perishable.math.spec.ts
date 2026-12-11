import { Batch, capToStock, consume, expiringN, reconcile } from './perishable.math';

const A = (remaining: number): Batch => ({ id: 1n, remaining, expiresAt: new Date('2027-01-15') });
const B = (remaining: number): Batch => ({ id: 2n, remaining, expiresAt: new Date('2027-03-15') });
const rem = (bs: Batch[]): number[] => bs.map((b) => b.remaining);

describe('consume', () => {
  it('takes earliest expiry first', () => {
    expect(rem(consume([A(5), B(10)], 7))).toEqual([0, 8]);
  });
  it('is order-independent and keeps input order', () => {
    expect(rem(consume([B(10), A(5)], 7))).toEqual([8, 0]);
  });
  it('never goes below zero when units exceed total', () => {
    expect(rem(consume([A(5), B(10)], 99))).toEqual([0, 0]);
  });
  it('ignores zero/negative units', () => {
    expect(rem(consume([A(5)], 0))).toEqual([5]);
    expect(rem(consume([A(5)], -3))).toEqual([5]);
  });
  it('does not mutate the input', () => {
    const input = [A(5), B(10)];
    const out = consume(input, 7);
    expect(rem(input)).toEqual([5, 10]);
    expect(out).not.toBe(input);
  });
});

describe('reconcile', () => {
  it('logged order out is consumed', () => {
    expect(reconcile({ lastStock: 20, stockNow: 15, orderOut: 5, orderIn: 0 }).consumed).toBe(5);
  });
  it('a return (undated) consumes nothing', () => {
    expect(reconcile({ lastStock: 20, stockNow: 21, orderOut: 0, orderIn: 1 }).consumed).toBe(0);
  });
  it('unlogged manual decrease is consumed', () => {
    expect(reconcile({ lastStock: 20, stockNow: 12, orderOut: 0, orderIn: 0 }).consumed).toBe(8);
  });
  it('unlogged sync up consumes nothing', () => {
    expect(reconcile({ lastStock: 20, stockNow: 30, orderOut: 0, orderIn: 0 }).consumed).toBe(0);
  });
  it('order out plus unlogged decrease adds up', () => {
    expect(reconcile({ lastStock: 20, stockNow: 10, orderOut: 5, orderIn: 0 }).consumed).toBe(10);
  });
});

describe('capToStock', () => {
  it('consumes the excess earliest first', () => {
    expect(rem(capToStock([A(10), B(10)], 5))).toEqual([0, 5]);
  });
  it('is a no-op when within stock', () => {
    expect(rem(capToStock([A(2), B(3)], 5))).toEqual([2, 3]);
  });
  it('stock 0 empties all, negative stock treated as 0', () => {
    expect(rem(capToStock([A(2), B(3)], 0))).toEqual([0, 0]);
    expect(rem(capToStock([A(2), B(3)], -4))).toEqual([0, 0]);
  });
  it('does not mutate the input', () => {
    const input = [A(10), B(10)];
    capToStock(input, 5);
    expect(rem(input)).toEqual([10, 10]);
  });
});

describe('expiringN', () => {
  it('is min(remaining, stock)', () => {
    expect(expiringN(A(5), 3)).toBe(3);
    expect(expiringN(A(5), 9)).toBe(5);
    expect(expiringN(A(5), -1)).toBe(0);
  });
});
