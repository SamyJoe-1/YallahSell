"use client";

import * as React from "react";
import { checkPhone, type PhoneCheck } from "@/lib/api/auth";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";

/**
 * Phone input helpers shared by the sign-up form and /phone-checker.
 *
 * The browser does NOT validate phones itself: every decision comes from the
 * backend's `phoneCheck` (Google libphonenumber metadata, the same function
 * `register` runs). One source of truth — the form can never accept what the
 * server will refuse, and no ~150 KB metadata ships to the browser.
 */

/** The one message users see for any bad phone (matches the backend). */
export const INVALID_PHONE = "This is not a valid phone number";

/** Arabic-Indic/Persian digits → ASCII; keeps digits and one leading "+". */
export function sanitizePhoneInput(raw: string): string {
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const plus = ascii.trimStart().startsWith("+");
  return (plus ? "+" : "") + ascii.replace(/\D/g, "");
}

/**
 * Split the server's E.164 back into the PhoneField's two halves, choosing a
 * dial entry from the picker list. Prefers the number's own country (so a
 * switched +966 → +20 shows the Egyptian entry), then the current selection,
 * then the longest matching code (`1268` over `1`).
 */
export function splitForField(
  e164: string,
  callingCode: string,
  country: string | null | undefined,
  current: string,
): { code: string; local: string } {
  const digits = e164.replace(/^\+/, "");
  const fits = WORLD_DIAL_CODES.filter(
    (w) => digits.startsWith(w.phoneCode) && digits.length > w.phoneCode.length,
  );
  const pick =
    fits.find((w) => w.code === country) ??
    fits.find((w) => w.phoneCode === current) ??
    [...fits].sort((a, b) => b.phoneCode.length - a.phoneCode.length)[0];
  const code = pick?.phoneCode ?? callingCode;
  return { code, local: digits.slice(code.length) };
}

/** Debounced live check of (phone, dial code, country) against the server. */
export function usePhoneCheck(
  phone: string,
  dialCode: string,
  country: string | null | undefined,
  delayMs = 450,
  /** Called with each fresh answer for the CURRENT input (stale ones dropped). */
  onResult?: (result: PhoneCheck) => void,
): { result: PhoneCheck | null } {
  const onResultRef = React.useRef(onResult);
  React.useEffect(() => {
    onResultRef.current = onResult;
  });
  const key = `${dialCode}|${country ?? ""}|${phone}`;
  const [state, setState] = React.useState<{ key: string; result: PhoneCheck } | null>(null);

  React.useEffect(() => {
    if (!phone) return;
    let live = true;
    const t = setTimeout(() => {
      checkPhone({
        phone,
        dialCode: dialCode || undefined,
        countryCode: country || undefined,
      })
        .then((result) => {
          if (!live) return;
          setState({ key, result });
          onResultRef.current?.(result);
        })
        .catch(
          (err: unknown) =>
            live &&
            setState({
              key,
              result: {
                ok: false,
                dialCodeSwitched: false,
                reason: "REQUEST_FAILED",
                message: err instanceof Error ? err.message : "Could not check this number.",
              },
            }),
        );
    }, delayMs);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, phone, dialCode, country, delayMs]);

  return { result: phone && state?.key === key ? state.result : null };
}
