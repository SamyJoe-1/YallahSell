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
 * WHY NOT libphonenumber
 * ─────────────────────────────────────────────────────────────────────────────
 * google-libphonenumber is 500KB of metadata for 240 countries to serve NINE,
 * and it is a dependency on the hot intake path. The rules that actually matter
 * here are the trunk-zero strip, the longest-prefix match and a length range —
 * about forty lines, fully tested, with no version to keep in sync. If the
 * platform ever sells outside the Gulf, swapping the innards of this one
 * function is the whole migration, because nothing else knows how a phone is
 * shaped.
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

/**
 * A country we have never sold in yet still has to be storable — an operator
 * adds the tenth country before anyone updates this file. Permissive, and the
 * unique index still does its job.
 */
const DEFAULT_LENGTH = { min: 6, max: 14 };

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
function toAsciiDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x0660 && c <= 0x0669) out += String(c - 0x0660);
    else if (c >= 0x06f0 && c <= 0x06f9) out += String(c - 0x06f0);
    else out += ch;
  }
  return out;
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

  // Longest prefix first: 966 must be tried before 96 would be, and if a
  // one-digit code is ever added it must not shadow a three-digit one.
  const codes = [...new Set([preferredCode, ...knownCodes].filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );

  const limits = (code: string) => LENGTHS[code] ?? DEFAULT_LENGTH;

  /** Strip the national trunk prefix. "050…" and "50…" are one number. */
  const strip = (s: string) => s.replace(/^0+/, '');

  const fits = (code: string, national: string) => {
    const l = limits(code);
    return national.length >= l.min && national.length <= l.max;
  };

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

  const l = limits(preferredCode);
  throw new PhoneError(
    l.min === l.max
      ? `A phone number for +${preferredCode} has ${l.min} digits after the country code`
      : `That phone number does not look valid for +${preferredCode}`,
  );
}

/** Display form for a stored pair: "+966 501234567". */
export function formatPhone(code: string, national: string): string {
  return `+${code} ${national}`;
}
