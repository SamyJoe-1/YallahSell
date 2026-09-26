import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  COUNTRY_TIMEZONE,
  DEFAULT_TIMEZONE,
  timezoneForCountry,
} from './country-timezone';
import { isValidTimeZone } from './zoned-time';

describe('timezoneForCountry', () => {
  it('maps a known country and is case/space tolerant', () => {
    expect(timezoneForCountry('EG')).toBe('Africa/Cairo');
    expect(timezoneForCountry(' sa ')).toBe('Asia/Riyadh');
    expect(timezoneForCountry('AE')).toBe('Asia/Dubai');
  });

  it('falls back to Cairo — never UTC — for missing, malformed or unlisted codes', () => {
    for (const v of [null, undefined, '', '  ', 'EN', 'ZZ', 'EGY']) {
      expect(timezoneForCountry(v)).toBe(DEFAULT_TIMEZONE);
    }
    expect(DEFAULT_TIMEZONE).toBe('Africa/Cairo');
  });

  it('only ever assigns a zone this runtime can resolve', () => {
    for (const [code, tz] of Object.entries(COUNTRY_TIMEZONE)) {
      expect({ code, ok: isValidTimeZone(tz) }).toEqual({ code, ok: true });
    }
  });
});

describe('063_users_timezone_by_country.sql stays in sync with COUNTRY_TIMEZONE', () => {
  const sql = readFileSync(
    join(
      __dirname,
      '../../../prisma/catalog/migrations/063_users_timezone_by_country.sql',
    ),
    'utf8',
  );
  const fromSql = Object.fromEntries(
    [...sql.matchAll(/WHEN '([A-Z]{2})' THEN '([^']+)'/g)].map((m) => [m[1], m[2]]),
  );

  it('has exactly the same country → zone pairs', () => {
    expect(fromSql).toEqual(COUNTRY_TIMEZONE);
  });

  it('defaults to Cairo and only rewrites rows still on the old UTC default', () => {
    expect(sql).toContain("SET DEFAULT 'Africa/Cairo'");
    expect(sql).toContain("ELSE 'Africa/Cairo'");
    expect(sql).toMatch(/WHERE `timezone` = 'UTC';/);
  });
});
