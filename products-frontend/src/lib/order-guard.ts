/**
 * 104 — the browser half of the abuse engine and of form validation.
 *
 *   • PHONE RULES — the SAME table as the API (`backend/src/orders/phone.ts`),
 *     so a number the server would refuse is caught before anything is sent.
 *   • DEVICE IDENTITY — a random id kept in this browser (localStorage + a
 *     first-party cookie, so clearing one does not lose it) and a fingerprint
 *     of stable browser traits. The API hard-blocks only the id; the
 *     fingerprint is a soft signal (it can collide across identical phones).
 *   • REFUSALS — the API tags every refusal with `details.reason`; this turns
 *     that into a typed error the forms can react to.
 */

/** Digits after the country code, per country. Keep in step with the API. */
export const PHONE_LENGTHS: Record<string, { min: number; max: number }> = {
  "966": { min: 9, max: 9 }, // Saudi Arabia
  "965": { min: 8, max: 8 }, // Kuwait
  "971": { min: 9, max: 9 }, // UAE
  "973": { min: 8, max: 8 }, // Bahrain
  "974": { min: 8, max: 8 }, // Qatar
  "968": { min: 8, max: 8 }, // Oman
  "218": { min: 9, max: 9 }, // Libya
  "964": { min: 10, max: 10 }, // Iraq
  "962": { min: 9, max: 9 }, // Jordan
};
const DEFAULT_LENGTH = { min: 6, max: 14 };

/** Fallback dial code when the store's own country code is not offered. */
export const DEFAULT_PHONE_CODE = "966";

/**
 * The STORE'S OWN country code first (a Kuwait store opens on +965, so its
 * customers' 8-digit numbers are valid as typed); +966 only as the fallback
 * (owner's decision, 2026-11-04).
 */
export function defaultPhoneCode(codes: string[], storeCode?: string | null): string {
  if (storeCode && codes.includes(storeCode)) return storeCode;
  if (codes.includes(DEFAULT_PHONE_CODE)) return DEFAULT_PHONE_CODE;
  return codes[0] ?? DEFAULT_PHONE_CODE;
}

/** Arabic-Indic / Persian digits → ASCII, then digits only. */
export function asciiDigits(raw: string): string {
  let out = "";
  for (const ch of raw ?? "") {
    const c = ch.codePointAt(0)!;
    if (c >= 0x0660 && c <= 0x0669) out += String(c - 0x0660);
    else if (c >= 0x06f0 && c <= 0x06f9) out += String(c - 0x06f0);
    else out += ch;
  }
  return out.replace(/\D/g, "");
}

/**
 * The national number the API will accept for `code`, or null. Mirrors the
 * server: a pasted full number carrying the code is accepted, trunk zeros are
 * dropped, and the length must match the country exactly.
 */
export function nationalNumber(code: string, raw: string): string | null {
  let d = asciiDigits(raw);
  if (code && d.startsWith(code) && d.length > code.length + 5) d = d.slice(code.length);
  d = d.replace(/^0+/, "");
  const l = PHONE_LENGTHS[code] ?? DEFAULT_LENGTH;
  return d.length >= l.min && d.length <= l.max ? d : null;
}

export function phoneDigitsHint(code: string): number | null {
  const l = PHONE_LENGTHS[code];
  return l && l.min === l.max ? l.min : null;
}

/* ── device identity ─────────────────────────────────────────────────────── */

const ID_KEY = "ys_did";
let identity: Promise<{ deviceId: string; fingerprint: string }> | null = null;

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([A-Za-z0-9-]{16,64})`));
  return m ? m[1] : null;
}

function storedId(): string {
  let id: string | null = null;
  try {
    id = localStorage.getItem(ID_KEY);
  } catch {
    /* private mode */
  }
  if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) id = readCookie(ID_KEY);
  if (!id) id = crypto.randomUUID();
  try {
    localStorage.setItem(ID_KEY, id);
  } catch {
    /* private mode */
  }
  // Two years, first-party, never sent cross-site.
  document.cookie = `${ID_KEY}=${id}; Max-Age=63072000; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  return id;
}

async function fingerprint(): Promise<string> {
  const nav = navigator as Navigator & { deviceMemory?: number };
  let canvas = "";
  try {
    const c = document.createElement("canvas");
    const g = c.getContext("2d");
    if (g) {
      g.textBaseline = "top";
      g.font = "14px Arial";
      g.fillText("yallahsell-✓-٣", 2, 2);
      canvas = c.toDataURL().slice(-64);
    }
  } catch {
    /* blocked */
  }
  const parts = [
    nav.userAgent,
    nav.language,
    nav.platform,
    nav.hardwareConcurrency,
    nav.deviceMemory ?? "",
    screen.width,
    screen.height,
    screen.colorDepth,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    canvas,
  ].join("|");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts));
  return Array.from(new Uint8Array(buf).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Stable for the life of the tab; computed once. */
export function deviceIdentity(): Promise<{ deviceId: string; fingerprint: string }> {
  if (!identity) {
    identity = (async () => {
      const deviceId = storedId();
      let fp = "";
      try {
        fp = await fingerprint();
      } catch {
        fp = "";
      }
      return { deviceId, fingerprint: fp };
    })();
  }
  return identity;
}

/* ── refusals ────────────────────────────────────────────────────────────── */

export type RefusalReason = "challenge" | "limit" | "blocked" | "unavailable" | "other";

export class OrderRefusal extends Error {
  constructor(
    message: string,
    readonly reason: RefusalReason,
    readonly whatsapp: string | null = null,
  ) {
    super(message);
  }
}

/** Turn a GraphQL `errors[0]` into an `OrderRefusal`. */
export function refusalFrom(err: {
  message: string;
  extensions?: { details?: { reason?: string; whatsapp?: string | null } };
}): OrderRefusal {
  const r = err.extensions?.details?.reason;
  const reason: RefusalReason =
    r === "challenge" || r === "limit" || r === "blocked" || r === "unavailable" ? r : "other";
  return new OrderRefusal(err.message, reason, err.extensions?.details?.whatsapp ?? null);
}
