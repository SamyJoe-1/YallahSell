import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

/**
 * Phone normalisation.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE PROBLEM THIS SOLVES IS A DATA PROBLEM, NOT A FORMATTING ONE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * Agents do not type phone numbers, they PASTE them — out of WhatsApp, out of a
 * Shopify order, out of a Google Sheet. What lands in the field is any of:
 *
 *     +966 50 123 4567      00966501234567       966-50-123-4567
 *     0501234567            501234567            ٠٥٠١٢٣٤٥٦٧
 *
 * Every one of those is the same telephone. Stored as typed, they are six
 * different customers: the duplicate check misses, "has he ordered before"
 * misses, the WhatsApp deep link 404s, and the same person gets called twice by
 * two agents who each believe they found a fresh lead.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SO: ONE CANONICAL FORM, AND IT IS DECIDED SERVER-SIDE
 * ─────────────────────────────────────────────────────────────────────────────
 * `normalisePhone` returns the triple that gets stored:
 *
 *     code      the dial prefix, digits only, no '+'   → "966"
 *     national  the subscriber number, no trunk '0'    → "501234567"
 *     e164      code + national                        → "966501234567"
 *
 * `e164` is UNIQUE on `clients` and indexed on `orders`. That uniqueness is the
 * whole point, and it only holds because this function is the ONLY thing that
 * produces the value — a client-side concat of two form fields would put
 * "+966" and "0501234567" together and defeat the index without ever tripping
 * it. The DB backs the rule up with ck_clients_phone_digits.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHERE THE DIAL CODES COME FROM
 * ─────────────────────────────────────────────────────────────────────────────
 * `countries` holds only the markets we SELL in, but their customers carry phones
 * from everywhere (`923308925455` on a UAE order is Pakistan). So a number that is
 * not a local one is matched against every country in libphonenumber, and only a
 * number that matches nothing falls back to the order's country.
 */

/**
 * Per-dial-code subscriber-number lengths, EXCLUDING the trunk zero.
 *
 * Mobile ranges for the nine countries we operate in. A number outside the
 * range is rejected rather than stored: a 7-digit "phone" is a typo that costs
 * a delivery, and finding it at intake is far cheaper than finding it when the
 * driver calls.
 */
const LENGTHS: Record<string, { min: number; max: number }> = {
  '966': { min: 9, max: 9 }, // Saudi Arabia   5XXXXXXXX
  '965': { min: 8, max: 8 }, // Kuwait
  '971': { min: 9, max: 9 }, // UAE            5XXXXXXXX
  '973': { min: 8, max: 8 }, // Bahrain
  '974': { min: 8, max: 8 }, // Qatar
  '968': { min: 8, max: 8 }, // Oman
  '218': { min: 9, max: 9 }, // Libya
  '964': { min: 10, max: 10 }, // Iraq         7XXXXXXXXX
  '962': { min: 9, max: 9 }, // Jordan
};

export interface NormalisedPhone {
  /** Dial prefix, digits only. */
  code: string;
  /** Subscriber number, trunk zero stripped. */
  national: string;
  /** code + national. The identity. */
  e164: string;
}

export class PhoneError extends Error {}

/** Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits → ASCII. */
export function toAsciiDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x0660 && c <= 0x0669) out += String(c - 0x0660);
    else if (c >= 0x06f0 && c <= 0x06f9) out += String(c - 0x06f0);
    else out += ch;
  }
  return out;
}

/** Is `national` (no trunk zero) a REAL number of the order's own country? */
function isLocal(code: string, national: string): boolean {
  if (!code) return false;
  return parsePhoneNumberFromString(`+${code}${national}`)?.isValid() ?? false;
}

/** Shorter than this with no '+', it is a mistyped local number, not a foreign one. */
const MIN_BARE_INTERNATIONAL = 10;

/**
 * Read a number that carries a country code, from any country in the world.
 * `null` when it is a local number or carries no code we can be sure of.
 *
 * Dial codes are prefix-free (no code starts another), so at most one can match.
 * Without a '+' the match must also be a MOBILE: a stated code is a fact, a bare
 * run of digits is a guess, and a mistyped local number must not become a foreign
 * landline.
 */
function detectWorldCode(
  digits: string,
  preferredCode: string,
  explicitlyInternational: boolean,
): NormalisedPhone | null {
  const bare = digits.replace(/^0+/, '');
  if (!explicitlyInternational && isLocal(preferredCode, bare)) return null;

  const read = (d: string, anyType: boolean): NormalisedPhone | null => {
    if (!anyType && d.length < MIN_BARE_INTERNATIONAL) return null;
    const p = parsePhoneNumberFromString(`+${d}`);
    if (!p?.isValid()) return null;
    const type = p.getType();
    if (!anyType && type !== 'MOBILE' && type !== 'FIXED_LINE_OR_MOBILE') return null;
    const code: string = p.countryCallingCode;
    const national: string = p.nationalNumber;
    return { code, national, e164: code + national };
  };

  const found = read(bare, explicitlyInternational);
  if (found) return found;

  // Some shops put their own code in front of a number that is already complete:
  // "+971" + "923308925455".
  if (preferredCode && bare.startsWith(preferredCode)) {
    const rest = bare.slice(preferredCode.length).replace(/^0+/, '');
    if (!isLocal(preferredCode, rest)) return read(rest, false);
  }
  return null;
}

/**
 * Normalise a raw phone against a preferred dial code.
 *
 * `preferredCode` is the country code chosen in the form (or the order's
 * country). It is a HINT, not a command: when the pasted string clearly carries
 * its own prefix, the pasted one wins — an agent who pastes a Kuwaiti number
 * into a Saudi form has a Kuwaiti customer, and silently relabelling it 966
 * would send the parcel to the wrong country.
 *
 * @param raw           whatever was typed or pasted
 * @param preferredCode dial code selected in the form, digits only
 * @param knownCodes    every dial code the platform operates, for prefix
 *                      detection. Comes from `countries.phone_code` — never a
 *                      hardcoded list, so adding a country is a row, not a
 *                      deploy.
 */
export function normalisePhone(
  raw: string,
  preferredCode: string,
  knownCodes: readonly string[],
): NormalisedPhone {
  const cleaned = toAsciiDigits(String(raw ?? '')).trim();
  // Remember the intent BEFORE the punctuation is discarded: a leading '+' or
  // '00' is the caller stating "what follows starts with a country code", and
  // that statement is the difference between 966501234567 (a full number) and
  // a national number that happens to start with 9.
  const explicitlyInternational = /^\s*(\+|00)/.test(cleaned);

  let digits = cleaned.replace(/\D/g, '');
  if (explicitlyInternational) digits = digits.replace(/^0+/, '');
  if (!digits) throw new PhoneError('Phone number is required');

  const world = detectWorldCode(digits, preferredCode, explicitlyInternational);
  if (world) return world;

  // Longest prefix first: 966 must be tried before 96 would be, and if a
  // one-digit code is ever added it must not shadow a three-digit one.
  const codes = [...new Set([preferredCode, ...knownCodes].filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );

  /** Strip the national trunk prefix. "050…" and "50…" are one number. */
  const strip = (s: string) => s.replace(/^0+/, '');

  // No lengths of ours: the picker offers every country, so ask libphonenumber.
  // Otherwise "+92" left selected would accept a Saudi 501234567 as Pakistani.
  const fits = (code: string, national: string) => {
    const l = LENGTHS[code];
    return l
      ? national.length >= l.min && national.length <= l.max
      : isLocal(code, national);
  };

  // Some countries keep the leading 0 as part of the number (Italy, Benin,
  // Ivory Coast), so theirs is read whole, before any zero is stripped.
  if (!explicitlyInternational && preferredCode && !LENGTHS[preferredCode]) {
    const p = parsePhoneNumberFromString(`+${preferredCode}${digits}`);
    if (p?.isValid()) {
      const e164 = p.number.slice(1);
      return { code: preferredCode, national: e164.slice(preferredCode.length), e164 };
    }
  }

  // 1. The number carries a prefix and says so, or carries one that produces a
  //    valid subscriber number. This is the paste case, and it is the common one.
  for (const code of codes) {
    if (!digits.startsWith(code)) continue;
    const national = strip(digits.slice(code.length));
    if (fits(code, national)) return { code, national, e164: code + national };
  }

  // 2. No prefix: the digits are a national number in the preferred country.
  //    Checked SECOND so that a pasted "+965…" in a Saudi form is read as
  //    Kuwait rather than mangled into a Saudi number that fails the length.
  {
    const national = strip(digits);
    if (fits(preferredCode, national)) {
      return {
        code: preferredCode,
        national,
        e164: preferredCode + national,
      };
    }
  }

  // 3. Explicitly international but matching no known prefix. Accept it whole
  //    rather than guessing: refusing would block a legitimate foreign number,
  //    and inventing a split would file it under the wrong country forever.
  if (explicitlyInternational) {
    for (const code of codes) {
      if (digits.startsWith(code) && digits.length > code.length) {
        const national = strip(digits.slice(code.length));
        return { code, national, e164: code + national };
      }
    }
  }

  const l = LENGTHS[preferredCode];
  throw new PhoneError(
    l
      ? `A phone number for +${preferredCode} has ${l.min} digits after the country code`
      : `That phone number does not look valid for +${preferredCode}`,
  );
}

/**
 * Every ITU-T E.164 country calling code, digits only.
 *
 * This list exists for ONE job: when an intake payload carries a `+`-prefixed
 * number for a country the platform does not operate in yet (a Shopify store
 * that also ships Egypt, say), recognise the dial code so the order stores
 * `code = "20"` / `national = "1007415843"` instead of being thrown away. It is
 * NOT used by the strict form path and it carries no length rules — it only
 * answers "does this string begin with a real country code".
 *
 * Kept here rather than pulled from libphonenumber for the same reason the rest
 * of this file is: it is a flat constant with no version to sync, ~230 short
 * strings, and swapping it is the whole migration if the shape of the problem
 * ever changes.
 */
// prettier-ignore
const WORLD_DIAL_CODES: readonly string[] = [
  '1',
  '7',
  '20','27','30','31','32','33','34','36','39','40','41','43','44','45','46','47',
  '48','49','51','52','53','54','55','56','57','58','60','61','62','63','64','65',
  '66','81','82','84','86','90','91','92','93','94','95','98',
  '211','212','213','216','218','220','221','222','223','224','225','226','227',
  '228','229','230','231','232','233','234','235','236','237','238','239','240',
  '241','242','243','244','245','246','248','249','250','251','252','253','254',
  '255','256','257','258','260','261','262','263','264','265','266','267','268',
  '269','290','291','297','298','299','350','351','352','353','354','355','356',
  '357','358','359','370','371','372','373','374','375','376','377','378','380',
  '381','382','383','385','386','387','389','420','421','423','500','501','502',
  '503','504','505','506','507','508','509','590','591','592','593','594','595',
  '596','597','598','599','670','672','673','674','675','676','677','678','679',
  '680','681','682','683','685','686','687','688','689','690','691','692','850',
  '852','853','855','856','870','880','886','960','961','962','963','964','965',
  '966','967','968','970','971','972','973','974','975','976','977','992','993',
  '994','995','996','998',
];

/**
 * Bulk-import normaliser. Strict rules first; then, ONLY if those fail, accept a
 * number that carries a foreign dial code WITHOUT a '+' — spreadsheets strip the
 * '+' (and Excel turns the cell into a plain number), so `213558575126` arrives
 * in a Saudi file as an Algerian number the platform doesn't operate in.
 *
 * Safe against typos: it needs 11–15 digits (a mistyped 8–10 digit Gulf number
 * still fails), a real ITU code at the front, and 7–12 national digits.
 */
export function normalisePhoneImport(
  raw: string,
  preferredCode: string,
  knownCodes: readonly string[],
): NormalisedPhone {
  try {
    return normalisePhone(raw, preferredCode, knownCodes);
  } catch (e) {
    if (!(e instanceof PhoneError)) throw e;
    const digits = toAsciiDigits(String(raw ?? '')).replace(/\D/g, '').replace(/^0+/, '');
    if (digits.length >= 11 && digits.length <= 15) {
      const codes = [...WORLD_DIAL_CODES].sort((a, b) => b.length - a.length);
      for (const code of codes) {
        if (!digits.startsWith(code)) continue;
        const national = digits.slice(code.length).replace(/^0+/, '');
        if (national.length >= 7 && national.length <= 12) {
          return { code, national, e164: code + national };
        }
      }
    }
    throw e;
  }
}

/**
 * The intake-path normaliser. Same output shape as {@link normalisePhone}, but
 * a payload is NEVER refused for the way its phone is written — an order that
 * reached the queue already has a customer waiting for a call, and dropping it
 * on a length rule is the wrong trade on this side of the wire (the create form
 * still uses the strict version, where a 7-digit typo is caught before it costs
 * a delivery).
 *
 * Resolution order:
 *   1. Strict rules first — a Gulf number still lands as a clean, indexed
 *      triple, exactly as the form would store it.
 *   2. A `+` / `00` number whose code is not one we operate: match it against
 *      the world dial-code table, so `+20…` files under Egypt rather than being
 *      forced into the order's country.
 *   3. A `+` / `00` number matching no known code at all: drop the `+`, store
 *      the whole thing as the national part with an EMPTY code — a deliberate
 *      "prefix unknown" marker (`client_phone_code` is `VARCHAR(6) NOT NULL
 *      DEFAULT ''`; NULL would need a migration and buys nothing the empty
 *      string doesn't).
 *   4. No `+`: treat the digits as a national number in the order's country,
 *      without the length check.
 *
 * The only thing still fatal is a phone with no digits, or one that cannot be
 * made to satisfy `ck_clients_phone_digits` (`phone_e164 REGEXP '^[0-9]{6,20}$'`)
 * — at that point there is nothing to call.
 */
export function normalisePhoneLoose(
  raw: string,
  preferredCode: string,
  knownCodes: readonly string[],
): NormalisedPhone {
  try {
    return normalisePhone(raw, preferredCode, knownCodes);
  } catch (e) {
    if (!(e instanceof PhoneError)) throw e;
  }

  const cleaned = toAsciiDigits(String(raw ?? '')).trim();
  const explicitlyInternational = /^\s*(\+|00)/.test(cleaned);
  let digits = cleaned.replace(/\D/g, '');
  if (explicitlyInternational) digits = digits.replace(/^0+/, '');
  if (!digits) throw new PhoneError('Phone number is required');

  const strip = (s: string): string => s.replace(/^0+/, '');
  const withinCheck = (s: string): boolean => s.length >= 6 && s.length <= 20;

  if (explicitlyInternational) {
    const codes = [
      ...new Set(
        [preferredCode, ...knownCodes, ...WORLD_DIAL_CODES].filter(Boolean),
      ),
    ].sort((a, b) => b.length - a.length);

    for (const code of codes) {
      if (!digits.startsWith(code)) continue;
      const national = strip(digits.slice(code.length));
      if (national.length >= 4 && withinCheck(code + national)) {
        return { code, national, e164: code + national };
      }
    }

    // A '+' number matching no code we know. Keep it whole under an empty code.
    if (withinCheck(digits)) {
      return { code: '', national: digits, e164: digits };
    }
    throw new PhoneError('Phone number is not a usable length');
  }

  // No prefix stated: the digits are a national number in the order's country.
  const national = strip(digits);
  const e164 = preferredCode + national;
  if (withinCheck(e164)) {
    return { code: preferredCode, national, e164 };
  }
  if (withinCheck(national)) {
    return { code: '', national, e164: national };
  }
  throw new PhoneError('Phone number is not a usable length');
}

/** Display form for a stored pair: "+966 501234567". */
export function formatPhone(code: string, national: string): string {
  return code ? `+${code} ${national}` : national;
}
