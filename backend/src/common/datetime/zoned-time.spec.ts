import { isValidTimeZone, naiveWallClockToInstant } from './zoned-time';

describe('naiveWallClockToInstant', () => {
  it('reads a Cairo summer wall clock as UTC+3', () => {
    expect(
      naiveWallClockToInstant('2026-09-25 15:00', 'Africa/Cairo')?.toISOString(),
    ).toBe('2026-09-25T12:00:00.000Z');
  });

  it('reads a Cairo winter wall clock as UTC+2', () => {
    expect(
      naiveWallClockToInstant('2026-01-15 15:00', 'Africa/Cairo')?.toISOString(),
    ).toBe('2026-01-15T13:00:00.000Z');
  });

  it('is the identity in UTC and accepts the T separator and seconds', () => {
    expect(
      naiveWallClockToInstant('2026-09-25T15:00:30', 'Etc/UTC')?.toISOString(),
    ).toBe('2026-09-25T15:00:30.000Z');
  });

  it('handles zones behind UTC', () => {
    expect(
      naiveWallClockToInstant('2026-09-25 15:00', 'America/New_York')?.toISOString(),
    ).toBe('2026-09-25T19:00:00.000Z');
  });

  it('resolves a spring-forward gap without throwing', () => {
    // 2026-03-08 02:30 does not exist in New York.
    const d = naiveWallClockToInstant('2026-03-08 02:30', 'America/New_York');
    expect(d).not.toBeNull();
    expect(Number.isNaN(d!.getTime())).toBe(false);
  });

  it('returns null for anything that is not a naive datetime', () => {
    for (const v of [
      '2026-09-25', // date-only: a DATE column, must never shift
      '2026-09-25T15:00:00Z',
      '2026-09-25T15:00:00+03:00',
      'hello',
      '',
      '2026-13-40 25:61',
      '2026-02-31 10:00',
    ]) {
      expect(naiveWallClockToInstant(v, 'Africa/Cairo')).toBeNull();
    }
  });

  it('throws on an unknown zone so the caller can fall back', () => {
    expect(() => naiveWallClockToInstant('2026-09-25 15:00', 'Mars/Base')).toThrow();
  });
});

describe('isValidTimeZone', () => {
  it('accepts real zones and rejects junk without throwing', () => {
    expect(isValidTimeZone('Africa/Cairo')).toBe(true);
    expect(isValidTimeZone('Etc/UTC')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Base')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone(undefined)).toBe(false);
    expect(isValidTimeZone('x'.repeat(200))).toBe(false);
  });
});
