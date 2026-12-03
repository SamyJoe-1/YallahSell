/**
 * 133 — a bank account's details are a user-defined, ordered list of
 * key/value pairs (`merchant_bank_account.fields`, JSON). The FIRST pair is the
 * headline every label in the app shows.
 */
export interface BankField {
  key: string;
  value: string;
}

export const BANK_FIELDS_MAX = 100;
export const BANK_FIELD_KEY_MAX = 80;
export const BANK_FIELD_VALUE_MAX = 500;

/** Read the JSON column defensively — anything not a {key,value} pair is skipped. */
export function bankFields(json: unknown): BankField[] {
  if (!Array.isArray(json)) return [];
  return json.filter(
    (f): f is BankField =>
      typeof (f as BankField | null)?.key === 'string' &&
      typeof (f as BankField).value === 'string',
  );
}

/** `CIB · IBAN: EG12…` — the bank name alone when there is no detail. */
export function bankLabel(bankName: string, json: unknown): string {
  const first = bankFields(json)[0];
  return first ? `${bankName} · ${first.key}: ${first.value}` : bankName;
}
