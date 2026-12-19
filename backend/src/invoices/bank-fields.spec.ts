import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  BANK_REQUIRED_KEYS,
  bankFields,
  bankLabel,
  missingBankFields,
} from './bank-fields';
import { BankAccountInput } from './invoices.models';

const errorsFor = async (fields: unknown): Promise<number> =>
  (await validate(plainToInstance(BankAccountInput, { bankName: 'CIB', fields })))
    .length;

describe('bank account fields (133)', () => {
  it('labels an account by its FIRST pair, in the saved order', () => {
    const json = [
      { key: 'IBAN', value: 'EG12' },
      { key: 'SWIFT', value: 'CIBE' },
    ];
    expect(bankLabel('CIB', json)).toBe('CIB · IBAN: EG12');
    expect(bankLabel('CIB', [...json].reverse())).toBe('CIB · SWIFT: CIBE');
  });

  it('falls back to the bank name and skips malformed entries', () => {
    expect(bankLabel('CIB', null)).toBe('CIB');
    expect(bankLabel('CIB', [])).toBe('CIB');
    expect(bankFields([null, 'x', { key: 'a' }, { key: 'a', value: 'b' }])).toEqual(
      [{ key: 'a', value: 'b' }],
    );
  });

  it('names every required detail that is absent or blank', () => {
    const all = BANK_REQUIRED_KEYS.map((key) => ({ key, value: 'v' }));
    expect(missingBankFields(all)).toEqual([]);
    expect(
      missingBankFields(all.map((f) => ({ ...f, key: f.key.toUpperCase() }))),
    ).toEqual([]);
    expect(missingBankFields(all.filter((f) => f.key !== 'Phone'))).toEqual([
      'Phone',
    ]);
    expect(missingBankFields([])).toEqual(BANK_REQUIRED_KEYS);
  });

  it('accepts many fields and rejects empty, blank or oversized ones', async () => {
    const ok = { key: 'k', value: 'v' };
    expect(await errorsFor(Array.from({ length: 100 }, () => ok))).toBe(0);
    expect(await errorsFor([])).toBeGreaterThan(0);
    expect(await errorsFor(undefined)).toBeGreaterThan(0);
    expect(await errorsFor(Array.from({ length: 101 }, () => ok))).toBeGreaterThan(0);
    expect(await errorsFor([{ key: '   ', value: 'v' }])).toBeGreaterThan(0);
    expect(await errorsFor([{ key: 'k', value: '' }])).toBeGreaterThan(0);
    expect(await errorsFor([{ key: 'k'.repeat(81), value: 'v' }])).toBeGreaterThan(0);
    expect(await errorsFor([{ key: 'k', value: 'v'.repeat(501) }])).toBeGreaterThan(0);
  });
});
