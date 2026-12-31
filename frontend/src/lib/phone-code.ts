import type { DialCode } from "@/lib/api/geo";
import { dialCodeFor } from "@/lib/dial-codes";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";

/**
 * Dial prefix (digits, no `+`) for an ISO-3166 alpha-2 country, or `""`.
 * Our own `country` rows win; the world list covers everything else.
 * Shared by the sign-up form and the forced complete-profile page.
 */
export function phoneCodeForCountry(code: string | undefined | null): string {
  return (
    dialCodeFor(code) ||
    (WORLD_DIAL_CODES.find((w) => w.code === code)?.phoneCode ?? "")
  );
}

/** The order forms' picker: our own countries first, then the rest of the world. */
export function withWorldCodes(own: DialCode[]): DialCode[] {
  const ours = new Set(own.map((c) => c.phoneCode));
  return [...own, ...WORLD_DIAL_CODES.filter((w) => !ours.has(w.phoneCode))];
}
