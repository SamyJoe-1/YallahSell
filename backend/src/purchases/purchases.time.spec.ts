import {
  cairoDay,
  cairoMonths,
  purchaseWindow,
  windowDays,
} from './purchases.time';

describe('days of Order Purchases are Cairo days', () => {
  it('an order made after midnight in Cairo belongs to the new day', () => {
    // 00:30 on the 1st in Cairo (UTC+2) is still the 31st in UTC.
    expect(cairoDay(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
  });

  it('a picked range starts and ends at midnight in Cairo, winter and summer', () => {
    const range = (from: string, to: string) =>
      purchaseWindow({
        datePreset: 'custom',
        dateFrom: from,
        dateTo: to,
      } as never);
    expect(range('2026-12-01', '2026-12-31')).toEqual({
      gte: new Date('2026-11-30T22:00:00Z'),
      lt: new Date('2026-12-31T22:00:00Z'),
    });
    expect(range('2026-07-01', '2026-07-01').gte).toEqual(
      new Date('2026-06-30T21:00:00Z'),
    );
    const days = windowDays(range('2026-12-01', '2026-12-31'));
    expect([days.gte, days.lte]).toEqual([
      new Date('2026-12-01T00:00:00Z'),
      new Date('2026-12-31T00:00:00Z'),
    ]);
  });

  it('months begin at midnight in Cairo, across a year', () => {
    const m = cairoMonths(new Date('2027-01-15T10:00:00Z'), 3);
    expect(m.map((x) => x.month)).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(m[2].start).toEqual(new Date('2026-12-31T22:00:00Z'));
  });
});
