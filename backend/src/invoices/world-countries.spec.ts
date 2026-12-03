import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { WORLD_COUNTRIES, worldCountryName } from './world-countries';
import { BankAccountInput } from './invoices.models';

describe('bank account country (075 — world list, no `countries` link)', () => {
  it('names a code from the static world list', () => {
    expect(worldCountryName('SA')).toBe('Saudi Arabia');
    expect(worldCountryName('FR')).toBe('France');
  });

  it('returns null for null, empty and unknown codes (never throws)', () => {
    expect(worldCountryName(null)).toBeNull();
    expect(worldCountryName(undefined)).toBeNull();
    expect(worldCountryName('')).toBeNull();
    expect(worldCountryName('ZZ')).toBeNull();
  });

  it('is in step with the frontend picker list (same codes)', () => {
    const src = readFileSync(
      join(__dirname, '../../../frontend/src/lib/world-dial-codes.ts'),
      'utf8',
    );
    const front = [...src.matchAll(/code:\s*"([A-Z]{2})"/g)].map((m) => m[1]);
    expect(front.length).toBeGreaterThan(150);
    expect([...WORLD_COUNTRIES.keys()].sort()).toEqual([...front].sort());
  });

  const input = (countryCode?: string | null) =>
    plainToInstance(BankAccountInput, {
      bankName: 'Test Bank',
      fields: [{ key: 'Account number', value: '123456' }],
      isPrimary: false,
      countryCode,
    });

  it('accepts a world code, null, and an omitted country', async () => {
    expect(await validate(input('EG'))).toHaveLength(0);
    expect(await validate(input(null))).toHaveLength(0);
    expect(await validate(input(undefined))).toHaveLength(0);
  });

  it('rejects codes that are not in the world list', async () => {
    expect((await validate(input('ZZ'))).length).toBeGreaterThan(0);
    expect((await validate(input('sa'))).length).toBeGreaterThan(0);
    expect((await validate(input('SAU'))).length).toBeGreaterThan(0);
  });
});
