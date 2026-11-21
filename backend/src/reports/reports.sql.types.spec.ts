import { scopeWhere, type ReportScope } from './reports.sql';

const base = (extra: Partial<ReportScope>): ReportScope =>
  ({
    window: { from: new Date('2026-01-01'), to: new Date('2026-02-01') },
    dateField: 'CREATION',
    ...extra,
  }) as ReportScope;

describe('scopeWhere — order type filter', () => {
  it('adds no type predicate when unconstrained', () => {
    expect(scopeWhere(base({})).sql).not.toContain('o.type');
  });
  it('filters a single type', () => {
    const q = scopeWhere(base({ orderTypes: ['drop_shipping'] }));
    expect(q.sql).toContain('o.type IN (?)');
    expect(q.values).toContain('drop_shipping');
  });
  it('filters the Services group as three types', () => {
    const q = scopeWhere(base({ orderTypes: ['call_center', 'full_operation', 'logistic'] }));
    expect(q.sql).toContain('o.type IN (?,?,?)');
    expect(q.values).toEqual(expect.arrayContaining(['call_center', 'full_operation', 'logistic']));
  });
});
