import { normalisePhone, normalisePhoneLoose, PhoneError } from './phone';

/**
 * The point of these tests is ONE property:
 *
 *     Every way a human can write the same telephone must produce the same
 *     `e164`.
 *
 * That string is the unique key on `clients`. If two spellings survive to two
 * different values, the uniqueness constraint is decorative and the duplicate
 * customer is back.
 */
const CODES = ['966', '965', '971', '973', '974', '968', '218', '964', '962'];

describe('normalisePhone', () => {
  it('collapses every spelling of one Saudi number to one identity', () => {
    const spellings = [
      '+966501234567',
      '00966501234567',
      '966501234567',
      '0501234567',
      '501234567',
      '+966 50 123 4567',
      '(966) 50-123-4567',
      ' 0501234567 ',
    ];
    const results = spellings.map((s) => normalisePhone(s, '966', CODES).e164);
    expect(new Set(results)).toEqual(new Set(['966501234567']));
  });

  it('splits code and national part', () => {
    expect(normalisePhone('+966501234567', '966', CODES)).toEqual({
      code: '966',
      national: '501234567',
      e164: '966501234567',
    });
  });

  it('reads Arabic-Indic digits', () => {
    expect(normalisePhone('٠٥٠١٢٣٤٥٦٧', '966', CODES).e164).toBe('966501234567');
  });

  it('keeps a pasted foreign prefix instead of the form’s country', () => {
    // A Kuwaiti number pasted into a Saudi order is a Kuwaiti customer.
    // Relabelling it 966 would send the parcel to another country.
    expect(normalisePhone('+96551234567', '966', CODES)).toEqual({
      code: '965',
      national: '51234567',
      e164: '96551234567',
    });
  });

  it('does not mistake a national number for a country prefix', () => {
    // 96812345 in Oman's form is a local number, not "+968 12345".
    const r = normalisePhone('96812345', '968', CODES);
    expect(r.e164).toBe('96896812345');
  });

  it('strips the trunk zero exactly once', () => {
    expect(normalisePhone('00966 050 123 4567', '966', CODES).national).toBe(
      '501234567',
    );
  });

  it('rejects a number that is too short for its country', () => {
    expect(() => normalisePhone('5012345', '966', CODES)).toThrow(PhoneError);
  });

  it('rejects an empty value', () => {
    expect(() => normalisePhone('   ', '966', CODES)).toThrow(PhoneError);
  });

  it('handles every operating country', () => {
    const cases: Array<[string, string, string]> = [
      ['966', '0501234567', '966501234567'],
      ['965', '51234567', '96551234567'],
      ['971', '0501234567', '971501234567'],
      ['973', '36123456', '97336123456'],
      ['974', '33123456', '97433123456'],
      ['968', '91234567', '96891234567'],
      ['218', '911234567', '218911234567'],
      ['964', '7712345678', '9647712345678'],
      ['962', '791234567', '962791234567'],
    ];
    for (const [code, typed, expected] of cases) {
      expect(normalisePhone(typed, code, CODES).e164).toBe(expected);
    }
  });
});

describe('normalisePhoneLoose', () => {
  it('still produces the strict triple for an operating-country number', () => {
    expect(normalisePhoneLoose('+966501234567', '966', CODES)).toEqual({
      code: '966',
      national: '501234567',
      e164: '966501234567',
    });
  });

  it('recognises a foreign +code instead of forcing the order country', () => {
    // The case from the field: a Shopify store shipping Egypt, connection
    // country Saudi. The Egyptian dial code wins.
    expect(normalisePhoneLoose('+201007415843', '966', CODES)).toEqual({
      code: '20',
      national: '1007415843',
      e164: '201007415843',
    });
  });

  it('handles 00-prefixed foreign numbers too', () => {
    expect(normalisePhoneLoose('0090 532 123 4567', '966', CODES).e164).toBe(
      '905321234567',
    );
  });

  it('keeps an unknown-prefix number whole under an empty code', () => {
    // A '+' number whose leading digits match no real country code: keep it
    // verbatim (minus the '+') so the order is stored rather than dropped.
    const r = normalisePhoneLoose('+9995551234567', '966', CODES);
    expect(r.code).toBe('');
    expect(r.e164).toBe('9995551234567');
    expect(r.national).toBe('9995551234567');
  });

  it('never rejects a payload for phone length when no + is given', () => {
    const r = normalisePhoneLoose('12345', '966', CODES);
    expect(r).toEqual({ code: '966', national: '12345', e164: '96612345' });
  });

  it('still fails only when there is nothing to dial', () => {
    expect(() => normalisePhoneLoose('   ', '966', CODES)).toThrow(PhoneError);
    expect(() => normalisePhoneLoose('abc', '966', CODES)).toThrow(PhoneError);
  });
});

describe('normalisePhoneImport', () => {
  const { normalisePhoneImport } = require('./phone');
  it('accepts a +-less foreign code in a Saudi file', () => {
    expect(normalisePhoneImport('213558575126', '966', CODES).e164).toBe('213558575126');
  });
  it('still rejects a mistyped Gulf number', () => {
    expect(() => normalisePhoneImport('12345678', '966', CODES)).toThrow(PhoneError);
  });
});

/**
 * World dial codes. `CODES` holds only the operating countries on purpose: none
 * of the foreign codes below is a row in `countries`, exactly as in production.
 */
describe('world dial-code detection', () => {
  const { normalisePhoneImport } = require('./phone');
  const everyEntry: Array<[string, typeof normalisePhone]> = [
    ['form', normalisePhone],
    ['integration', normalisePhoneLoose],
    ['excel', normalisePhoneImport],
  ];

  describe.each(everyEntry)('%s', (_name, parse) => {
    it.each([
      // raw, order country, code, national
      ['923308925455', '971', '92', '3308925455'],
      ['+923308925455', '971', '92', '3308925455'],
      ['00923308925455', '966', '92', '3308925455'],
      ['919580985583', '971', '91', '9580985583'],
      ['8801988952543', '971', '880', '1988952543'],
      ['9779863944388', '971', '977', '9863944388'],
      ['93777576832', '971', '93', '777576832'],
      ['94701232561', '971', '94', '701232561'],
      ['201007415843', '966', '20', '1007415843'],
      ['213558575126', '966', '213', '558575126'],
      ['905321234567', '966', '90', '5321234567'],
      // Same length as an Iraqi number, but not a valid one.
      ['9613123456', '964', '961', '3123456'],
      ['6591234567', '964', '65', '91234567'],
      // An order country with no fixed length of ours (Egypt).
      ['923308925455', '20', '92', '3308925455'],
      ['01007415843', '20', '20', '1007415843'],
      // The sender put the shop's own code in front of a complete number.
      ['+971923308925455', '971', '92', '3308925455'],
      ['971923308925455', '971', '92', '3308925455'],
      ['20923308925455', '20', '92', '3308925455'],
    ])('%s in a +%s order is +%s %s', (raw, country, code, national) => {
      expect(parse(raw, country, CODES)).toEqual({
        code,
        national,
        e164: code + national,
      });
    });

    it.each([
      ['0501234567', '971', '971501234567'],
      ['0501234567', '966', '966501234567'],
      ['920123456', '966', '966920123456'],
      ['91234567', '968', '96891234567'],
      ['96812345', '968', '96896812345'],
      ['7712345678', '964', '9647712345678'],
    ])('%s stays a local +%s number', (raw, country, e164) => {
      expect(parse(raw, country, CODES).e164).toBe(e164);
    });
  });

  it('never turns a short mistyped local number into a foreign one', () => {
    // It is a valid mobile in +27; a Saudi typo is far likelier.
    expect(normalisePhoneLoose('270810828', '966', CODES).e164).toBe('966270810828');
  });

  it('falls back to the order country when no code can be found', () => {
    expect(normalisePhoneLoose('9198765432', '971', CODES)).toEqual({
      code: '971',
      national: '9198765432',
      e164: '9719198765432',
    });
    expect(() => normalisePhone('9198765432', '971', CODES)).toThrow(PhoneError);
  });
});

describe('a foreign code picked in the form', () => {
  it('accepts a real number of that country', () => {
    expect(normalisePhone('3308925455', '92', CODES).e164).toBe('923308925455');
    expect(normalisePhone('9711234567', '91', CODES).e164).toBe('919711234567');
  });
  it('keeps the leading zero where it is part of the number', () => {
    expect(normalisePhone('0612345678', '39', CODES).e164).toBe('390612345678');
    expect(normalisePhone('0123456789', '225', CODES).e164).toBe('2250123456789');
    expect(normalisePhone('07911123456', '44', CODES).e164).toBe('447911123456');
  });
  it('refuses a local number of the order country left under +92', () => {
    expect(() => normalisePhone('0501234567', '92', CODES)).toThrow(PhoneError);
  });
});
