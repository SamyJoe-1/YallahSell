import examples from 'libphonenumber-js/mobile/examples';
import {
  getCountries,
  getCountryCallingCode,
  getExampleNumber,
  type CountryCode,
} from 'libphonenumber-js/max';
import { normalizePhone, type PhoneCheckResult } from './phone-normalizer';

const e164 = (r: PhoneCheckResult): string => (r.ok ? r.e164 : `!${r.reason}`);

describe('normalizePhone — Egypt (owner examples)', () => {
  const want = '+201007415987';
  it.each([
    '1007415987',
    '01007415987',
    '201007415987',
    '+201007415987',
    '+2001007415987',
    '00201007415987',
    '0201007415987',
    '+20 100 741 5987',
    '010-0741-5987',
    '(010) 07415987',
    '٠١٠٠٧٤١٥٩٨٧',
    '‎01007415987',
  ])('%s → +201007415987', (raw) => {
    expect(e164(normalizePhone({ raw, dialCode: '20', country: 'EG' }))).toBe(want);
  });

  it.each(['011', '012', '015'])('accepts the %s mobile block', (p) => {
    const r = normalizePhone({ raw: `${p}23456789`, dialCode: '20', country: 'EG' });
    expect(r.ok && r.type).toBe('MOBILE');
  });

  it.each([
    ['01307415987', 'INVALID_FOR_COUNTRY'], // no 013 carrier
    // 9 digits is a legal EG landline LENGTH, so this is "invalid", not "short".
    ['0100741598', 'INVALID_FOR_COUNTRY'],
    ['0100', 'TOO_SHORT'],
    ['010074159871', 'TOO_LONG'],
    ['', 'EMPTY'],
    ['01007a15987', 'NOT_A_NUMBER'],
    ['0100+7415987', 'NOT_A_NUMBER'],
  ])('rejects %s (%s)', (raw, reason) => {
    const r = normalizePhone({ raw, dialCode: '20', country: 'EG' });
    expect(r.ok ? 'OK' : r.reason).toBe(reason);
  });

  it('accepts a Cairo landline', () => {
    const r = normalizePhone({ raw: '0223456789', dialCode: '20', country: 'EG' });
    expect(r.ok && [r.e164, r.type]).toEqual(['+20223456789', 'FIXED_LINE']);
  });
});

describe('normalizePhone — dial-code switch', () => {
  it('Egyptian number pasted with +966 selected switches to +20', () => {
    const r = normalizePhone({ raw: '201007415822', dialCode: '966', country: 'SA' });
    expect(r.ok && [r.e164, r.callingCode, r.nationalNumber, r.dialCodeSwitched]).toEqual([
      '+201007415822',
      '20',
      '1007415822',
      true,
    ]);
  });
  it('explicit +20 with +966 selected switches too', () => {
    const r = normalizePhone({ raw: '+201007415822', dialCode: '966', country: 'SA' });
    expect(r.ok && r.dialCodeSwitched).toBe(true);
  });
  it('a local trunk-0 number never switches country', () => {
    // 0201007415822 is not Saudi; must NOT become Egyptian.
    const r = normalizePhone({ raw: '0201007415822', dialCode: '966', country: 'SA' });
    expect(r.ok).toBe(false);
  });
  it('valid for the selected code wins over a foreign reading', () => {
    const r = normalizePhone({ raw: '501234567', dialCode: '966', country: 'SA' });
    expect(r.ok && [r.e164, r.dialCodeSwitched]).toEqual(['+966501234567', false]);
  });
});

describe('normalizePhone — country quirks', () => {
  it.each([
    // Italy keeps its 0 in international form.
    ['0612345678', '39', 'IT', '+390612345678'],
    ['+390612345678', '39', 'IT', '+390612345678'],
    ['3123456789', '39', 'IT', '+393123456789'],
    ['07911123456', '44', 'GB', '+447911123456'],
    ['+4407911123456', '44', 'GB', '+447911123456'],
    ['0501234567', '966', 'SA', '+966501234567'],
    ['+9660501234567', '966', 'SA', '+966501234567'],
    ['0501234567', '971', 'AE', '+971501234567'],
    ['042345678', '971', 'AE', '+97142345678'],
    ['(212) 555-0123'.replace('555-0123', '345-6789'), '1', 'US', '+12123456789'],
    // Antigua: dial entry 1268 + 7-digit local number.
    ['4641234', '1268', 'AG', '+12684641234'],
    ['2684641234', '1268', 'AG', '+12684641234'],
    ['12684641234', '1268', 'AG', '+12684641234'],
  ])('%s with +%s (%s) → %s', (raw, dialCode, country, want) => {
    expect(e164(normalizePhone({ raw, dialCode, country }))).toBe(want);
  });

  it('refuses toll-free numbers', () => {
    const r = normalizePhone({ raw: '08001234567', dialCode: '20', country: 'EG' });
    expect(r.ok ? 'OK' : r.reason).toBe('UNSUPPORTED_TYPE');
  });
  it('refuses an unknown dial code', () => {
    const r = normalizePhone({ raw: '1007415987', dialCode: '999', country: null });
    expect(r.ok ? 'OK' : r.reason).toBe('UNKNOWN_DIAL_CODE');
  });
  it('legacy client: full +E.164, no dial code', () => {
    expect(e164(normalizePhone({ raw: '+201007415987', country: 'EG' }))).toBe('+201007415987');
  });
});

/**
 * Every country in Google's metadata (245): its real example mobile number,
 * typed in every dirty form a user produces, must land on the same E.164.
 */
describe('normalizePhone — every country, every dirty form', () => {
  const rows = (getCountries() as CountryCode[]).map((c) => {
    const ex = getExampleNumber(c, examples)!;
    const cc = getCountryCallingCode(c) as string;
    const n = ex.nationalNumber as string;
    const nat = ex.formatNational().replace(/\D/g, ''); // with trunk prefix
    return { c, cc, n, nat, want: `+${cc}${n}` };
  });

  it.each(rows)('$c (+$cc) mobile $n', ({ c, cc, n, nat, want }) => {
    const forms: Record<string, string> = {
      national: n,
      nationalWithTrunk: nat,
      plusCode: `+${cc}${n}`,
      codeNoPlus: `${cc}${n}`,
      doubleZero: `00${cc}${n}`,
      plusCodeTrunk: `+${cc}${nat}`,
    };
    const got: Record<string, string> = {};
    for (const [k, raw] of Object.entries(forms)) {
      got[k] = e164(normalizePhone({ raw, dialCode: cc, country: c }));
    }
    expect(got).toEqual(Object.fromEntries(Object.keys(forms).map((k) => [k, want])));
  });

  // Selected code first: if `${cc}${n}` is ALSO a real Saudi number (PM
  // `508551234` = Saudi mobile 50…), it stays Saudi — that is the rule.
  it.each(rows.filter((r) => r.cc !== '966'))(
    '$c pasted with code while +966 selected → switches to +$cc unless valid Saudi',
    ({ cc, n, want }) => {
      const asSaudi = normalizePhone({ raw: `${cc}${n}`, dialCode: '966', country: 'SA' });
      const saudiOwn = normalizePhone({ raw: `+966${cc}${n}` });
      if (saudiOwn.ok) {
        expect(e164(asSaudi)).toBe(saudiOwn.e164);
      } else {
        expect(asSaudi.ok && [asSaudi.e164, asSaudi.dialCodeSwitched]).toEqual([want, true]);
      }
    },
  );
});
