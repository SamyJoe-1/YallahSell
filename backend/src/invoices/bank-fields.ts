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

/** A non-staff save must carry all of these (mirrored in BankAccountModal). */
export const BANK_REQUIRED_KEYS = [
  'Account number',
  'IBAN',
  'Phone',
  'First name',
  'Second name',
  'Third name',
  'Fourth name',
];

/** The required details that are absent or blank (names match any case). */
export function missingBankFields(fields: BankField[]): string[] {
  const have = new Set(
    fields.filter((f) => f.value.trim()).map((f) => f.key.trim().toLowerCase()),
  );
  return BANK_REQUIRED_KEYS.filter((k) => !have.has(k.toLowerCase()));
}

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
