import {
  getCountries,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
  type CountryCode,
  type NumberType,
  type PhoneNumber,
} from 'libphonenumber-js/max';

/**
 * Phone normalizer: turns whatever a user typed into ONE canonical E.164
 * number (`+201007415987`), or a precise reason why it is not a phone.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY GOOGLE'S METADATA AND NOT A REGEX PER COUNTRY
 * ═════════════════════════════════════════════════════════════════════════════
 * Number ranges, lengths, trunk prefixes and carrier blocks are maintained by
 * Google's libphonenumber project (the data Android uses) and change every
 * month somewhere in the world. Hand-written rules also get the exceptions
 * wrong — Italy keeps its leading 0 in international form (`+39 06…`), so a
 * naive "strip the 0" rule corrupts every Roman landline. The `max` metadata
 * validates the real allocated ranges (EG mobile = 10/11/12/15 only), not just
 * the length.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT IT FORGIVES (selected dial code +20, every line → +201007415987)
 * ═════════════════════════════════════════════════════════════════════════════
 *   1007415987 · 01007415987 · 201007415987 · +201007415987 · 00201007415987
 *   +2001007415987 (code + trunk 0) · 0201007415987 · ٠١٠٠٧٤١٥٩٨٧ (Arabic digits)
 *   spaces, dashes, dots, brackets, RTL marks.
 * And with +966 selected but an Egyptian number pasted (`201007415987`): the
 * number is invalid for +966, but `+20…` is a real Egyptian mobile, so the dial
 * code is SWITCHED to +20 (`dialCodeSwitched: true`). A switch is never tried
 * on input starting with a single 0 — that is a local trunk prefix, so a
 * mistyped local number can't be reinterpreted as a foreign one.
 *
 * Accepted types: mobile and landline (FIXED_LINE / FIXED_LINE_OR_MOBILE).
 * Toll-free, premium, VoIP, pager, shared-cost etc. are refused.
 *
 * Pure function, no I/O — cache policy: none (CPU only, microseconds).
 */

const ACCEPTED_TYPES: ReadonlySet<NumberType> = new Set<NumberType>([
  'MOBILE',
  'FIXED_LINE',
  'FIXED_LINE_OR_MOBILE',
]);

const CALLING_CODES: ReadonlySet<string> = new Set(
  getCountries().map((c) => getCountryCallingCode(c) as string),
);

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits → ASCII; bidi marks removed. */
function toAsciiDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[‎‏‪-‮⁦-⁩]/g, '');
}

export type PhoneRejectReason =
  | 'EMPTY'
  | 'NOT_A_NUMBER'
  | 'UNKNOWN_DIAL_CODE'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'INVALID_FOR_COUNTRY'
  | 'UNSUPPORTED_TYPE';

const MESSAGES: Record<PhoneRejectReason, string> = {
  EMPTY: 'Enter your phone number.',
  NOT_A_NUMBER: 'A phone number can only contain digits.',
  UNKNOWN_DIAL_CODE: 'Select a valid country code.',
  TOO_SHORT: 'This phone number is too short for the selected country code.',
  TOO_LONG: 'This phone number is too long for the selected country code.',
  INVALID_FOR_COUNTRY:
    'This is not a valid phone number for the selected country code.',
  UNSUPPORTED_TYPE:
    'Only mobile or landline numbers are accepted (no toll-free, premium or VoIP).',
};

export interface PhoneCheckInput {
  /** Exactly what the user typed/pasted. */
  raw: string;
  /** Selected dial code, digits only (`20`, `966`, `1268`). Optional. */
  dialCode?: string | null;
  /** Selected ISO-3166 alpha-2 country, used to pick the region inside a
   * shared calling code (+1 US/CA, +7 RU/KZ, +44 GB/JE…). Optional. */
  country?: string | null;
}

export type PhoneCheckResult =
  | {
      ok: true;
      /** What gets stored: `+201007415987`. */
      e164: string;
      /** `20` */
      callingCode: string;
      /** `1007415987` — the number after the calling code, no trunk 0. */
      nationalNumber: string;
      /** Region the number belongs to, null for non-geographic. */
      country: CountryCode | null;
      type: NumberType;
      /** The number belongs to a different calling code than selected. */
      dialCodeSwitched: boolean;
    }
  | { ok: false; reason: PhoneRejectReason; message: string };

interface Selection {
  callingCode: string;
  region?: CountryCode;
  /** NANP area code carried by a `1xxx` dial entry (`1268` → `268`). */
  area: string;
}

const fail = (reason: PhoneRejectReason): PhoneCheckResult => ({
  ok: false,
  reason,
  message: MESSAGES[reason],
});

function resolveSelection(
  dialCode: string | null | undefined,
  country: string | null | undefined,
): Selection | null | 'unknown' {
  const iso = (country ?? '').trim().toUpperCase();
  const supported = isSupportedCountry(iso) ? (iso as CountryCode) : undefined;
  const dc = (dialCode ?? '').replace(/\D/g, '');
  if (!dc) {
    return supported
      ? { callingCode: getCountryCallingCode(supported), region: supported, area: '' }
      : null;
  }
  // Calling codes are prefix-free, so at most one of these matches.
  const cc = [1, 2, 3].map((n) => dc.slice(0, n)).find((p) => CALLING_CODES.has(p));
  if (!cc) return 'unknown';
  const area = dc.slice(cc.length);
  if (area && !(cc === '1' && area.length === 3)) return 'unknown';
  const region =
    supported && getCountryCallingCode(supported) === cc ? supported : undefined;
  return { callingCode: cc, region, area };
}

export function normalizePhone(input: PhoneCheckInput): PhoneCheckResult {
  const raw = toAsciiDigits(input.raw ?? '').trim();
  if (!raw) return fail('EMPTY');
  if (/[^\d\s+\-().\/]/.test(raw) || raw.lastIndexOf('+') > 0) {
    return fail('NOT_A_NUMBER');
  }
  if (raw.length > 40) return fail('TOO_LONG');

  let digits = raw.replace(/\D/g, '');
  const explicitIntl = raw.startsWith('+') || digits.startsWith('00');
  if (!raw.startsWith('+') && digits.startsWith('00')) digits = digits.slice(2);
  if (!digits) return fail('EMPTY');

  const sel = resolveSelection(input.dialCode, input.country);
  if (sel === 'unknown') return fail('UNKNOWN_DIAL_CODE');

  let sawUnsupportedType = false;
  const accept = (
    pn: PhoneNumber | undefined,
    mustMatchSelected: boolean,
  ): PhoneCheckResult | null => {
    if (!pn || !pn.isValid()) return null;
    if (mustMatchSelected && sel && pn.countryCallingCode !== sel.callingCode) {
      return null;
    }
    const type = pn.getType();
    if (!type || !ACCEPTED_TYPES.has(type)) {
      sawUnsupportedType = true;
      return null;
    }
    return {
      ok: true,
      e164: pn.number,
      callingCode: pn.countryCallingCode,
      nationalNumber: pn.nationalNumber,
      country: pn.country ?? null,
      type,
      dialCodeSwitched: !!sel && pn.countryCallingCode !== sel.callingCode,
    };
  };
  const intl = (d: string): PhoneNumber | undefined =>
    parsePhoneNumberFromString(`+${d}`);
  const national = (d: string, s: Selection): PhoneNumber | undefined =>
    parsePhoneNumberFromString(
      d,
      s.region ? { defaultCountry: s.region } : { defaultCallingCode: s.callingCode },
    );

  const attempts: Array<() => PhoneCheckResult | null> = [];
  // 1. Explicit international (`+…` / `00…`) — trust its calling code,
  //    libphonenumber also drops a trunk 0 written after it (+2001…).
  if (explicitIntl) attempts.push(() => accept(intl(digits), false));
  if (sel) {
    // 2. Local / national forms for the selected code (01007…, 1007…, 2010…).
    attempts.push(() => {
      const r = accept(national(digits, sel), true);
      // Tie-break: `4915123456789` (DE) is BOTH a long German landline and
      // +49 + a mobile. When the digits start with the selected code and the
      // code-stripped reading is a mobile while the national one isn't, the
      // user pasted the code — take the mobile.
      if (r?.ok && r.type !== 'MOBILE' && digits.startsWith(sel.callingCode)) {
        const stripped = accept(intl(digits), true);
        if (stripped?.ok && stripped.type === 'MOBILE') return stripped;
      }
      return r;
    });
    if (sel.area && !digits.startsWith(sel.area)) {
      attempts.push(() => accept(national(sel.area + digits, sel), true));
    }
    // 3. Code written after stray zeros: 0201007415987, 0020…
    const z = digits.replace(/^0+/, '');
    if (z !== digits && z.startsWith(sel.callingCode)) {
      attempts.push(() => accept(intl(z), true));
    }
  }
  // 4. Another country's code typed without "+" while a different one is
  //    selected (or none is) → switch. Never for a local trunk-0 number.
  if (!explicitIntl && !digits.startsWith('0')) {
    attempts.push(() => accept(intl(digits), false));
  }

  for (const attempt of attempts) {
    const r = attempt();
    if (r) return r;
  }
  if (sawUnsupportedType) return fail('UNSUPPORTED_TYPE');

  const len = sel
    ? validatePhoneNumberLength(
        digits,
        sel.region ? sel.region : { defaultCallingCode: sel.callingCode },
      )
    : validatePhoneNumberLength(`+${digits}`);
  if (len === 'TOO_SHORT') return fail('TOO_SHORT');
  if (len === 'TOO_LONG') return fail('TOO_LONG');
  return fail('INVALID_FOR_COUNTRY');
}
