import { AllocationError, planAllocation, planSync, unallocated } from './sku-list.math';

const rows = (...s: number[]) => s.map((stock, i) => ({ skuId: `r${i + 1}`, stock }));
const moves = (o: Record<string, number>) => new Map(Object.entries(o));

describe('sku-list math (073)', () => {
  it('unallocated = total − Σ live rows', () => {
    expect(unallocated(100, [40, 40, 20])).toBe(0);
    expect(unallocated(140, [40, 40, 20])).toBe(40);
    expect(unallocated(80, [40, 40, 20])).toBe(-20);
  });

  // The owner's worked example, step by step.
  it('owner example: 40/40/20, QS 140 → +10 #3 → +30 #1 → +5 #2 needs confirm → 145', () => {
    let r = rows(40, 40, 20);
    let total = 140;
    expect(unallocated(total, r.map((x) => x.stock))).toBe(40);

    let p = planAllocation(total, r, moves({ r3: 10 }), false);
    expect(p.totalDelta).toBe(0);
    expect(p.unallocatedAfter).toBe(30);
    r = rows(40, 40, 30);

    p = planAllocation(total, r, moves({ r1: 30 }), false);
    expect(p.unallocatedAfter).toBe(0);
    r = rows(70, 40, 30);

    expect(() => planAllocation(total, r, moves({ r2: 5 }), false)).toThrow(AllocationError);
    p = planAllocation(total, r, moves({ r2: 5 }), true);
    expect(p.excess).toBe(5);
    expect(p.totalDelta).toBe(5);
    total += p.totalDelta;
    expect(total).toBe(145);
    expect(p.unallocatedAfter).toBe(0);
  });

  it('several rows in one save, inside the budget', () => {
    const p = planAllocation(140, rows(40, 40, 20), moves({ r1: 10, r2: 10, r3: 20 }), false);
    expect(p.totalDelta).toBe(0);
    expect(p.unallocatedAfter).toBe(0);
    expect(p.rows).toEqual([
      { skuId: 'r1', from: 40, to: 50 },
      { skuId: 'r2', from: 40, to: 50 },
      { skuId: 'r3', from: 20, to: 40 },
    ]);
  });

  it('negative unallocated is spread with minus; overshooting needs confirm and lowers the total', () => {
    const r = rows(40, 40, 20); // total 80 → −20
    const ok = planAllocation(80, r, moves({ r1: -15, r3: -5 }), false);
    expect(ok.totalDelta).toBe(0);
    expect(ok.unallocatedAfter).toBe(0);
    expect(() => planAllocation(80, r, moves({ r1: -25 }), false)).toThrow(AllocationError);
    const over = planAllocation(80, r, moves({ r1: -25 }), true);
    expect(over.totalDelta).toBe(-5);
    expect(over.unallocatedAfter).toBe(0);
  });

  it('a row never goes below zero, unknown rows and fractions are refused', () => {
    expect(() => planAllocation(100, rows(10), moves({ r1: -11 }), true)).toThrow(/holds only 10/);
    expect(() => planAllocation(100, rows(10), moves({ zz: 1 }), true)).toThrow(/does not belong/);
    expect(() => planAllocation(100, rows(10), moves({ r1: 1.5 }), true)).toThrow(/whole units/);
  });

  it('moving units between owners with nothing unallocated is free', () => {
    const p = planAllocation(100, rows(50, 50), moves({ r1: -10, r2: 10 }), false);
    expect(p.totalDelta).toBe(0);
    expect(p.excess).toBe(0);
  });

  it('giving with a negative balance is all excess', () => {
    expect(() => planAllocation(80, rows(50, 50), moves({ r1: 5 }), false)).toThrow(AllocationError);
    expect(planAllocation(80, rows(50, 50), moves({ r1: 5 }), true).totalDelta).toBe(5);
  });

  it('sync: one owner → row and total; several → pooled into unallocated', () => {
    expect(planSync(100, rows(100), 130)).toEqual({ kind: 'single', skuId: 'r1', from: 100, to: 130, totalTo: 130 });
    expect(planSync(100, rows(40, 40, 20), 140)).toEqual({ kind: 'pooled', totalFrom: 100, totalTo: 140, unallocatedAfter: 40 });
    expect(planSync(100, rows(40, 40, 20), 70)).toMatchObject({ kind: 'pooled', unallocatedAfter: -30 });
    expect(planSync(0, [], 12)).toMatchObject({ kind: 'pooled', totalTo: 12, unallocatedAfter: 12 });
    expect(planSync(5, rows(5), -3)).toMatchObject({ kind: 'single', to: 0 });
  });
});
