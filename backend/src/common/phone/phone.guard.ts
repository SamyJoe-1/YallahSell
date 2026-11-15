import { AppException } from '../errors/app.exception';
import { normalizePhone, type PhoneCheckInput } from './phone-normalizer';

/** The one message users see for any bad phone (reason goes in details). */
export const INVALID_PHONE_MESSAGE = 'This is not a valid phone number';

/** Normalized E.164 or a `VALIDATION_ERROR` on field `phone`. */
export function requireValidPhone(input: PhoneCheckInput): string {
  const r = normalizePhone(input);
  if (!r.ok) {
    throw AppException.validation(INVALID_PHONE_MESSAGE, {
      field: 'phone',
      reason: r.reason,
    });
  }
  return r.e164;
}

/**
 * Phone for an EDIT form (admin user, profile): empty ⇒ null; valid ⇒ E.164
 * (a fixable legacy value gets cleaned); invalid but identical to what is
 * already stored ⇒ kept as-is, so an unrelated edit is never blocked by an
 * old bad number; anything else ⇒ VALIDATION_ERROR.
 */
export function resolvePhoneForSave(input: {
  raw: string | null | undefined;
  dialCode?: string | null;
  country?: string | null;
  current?: string | null;
}): string | null {
  const raw = input.raw?.trim() ?? '';
  if (!raw) return null;
  const r = normalizePhone({ raw, dialCode: input.dialCode, country: input.country });
  if (r.ok) return r.e164;
  const sent = input.dialCode ? `+${input.dialCode}${raw}` : raw;
  if (input.current && input.current === sent) return input.current;
  throw AppException.validation(INVALID_PHONE_MESSAGE, {
    field: 'phone',
    reason: r.reason,
  });
}
