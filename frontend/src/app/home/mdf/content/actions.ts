"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  EDITABLE_LOCALES,
  saveContent,
  type EditableLocale,
} from "@/lib/marketing/content-store";
import { PUBLIC_ROUTES, type MarketingContent } from "@/lib/marketing/content";
import { localizedHref } from "@/lib/marketing/routes";

/**
 * Save handler for the temporary content editor.
 *
 * The passphrase is compared HERE, in a Server Action, and never in the page
 * component. A constant checked in client code would be compiled into the
 * public JS bundle and readable with view-source by any visitor — that is not a
 * weak lock, it is no lock. Keeping the comparison server-side means the string
 * never leaves the container.
 */
const PASSPHRASE = process.env.CONTENT_EDITOR_PASSPHRASE ?? "JustWritePassword";

/**
 * Brute-force brake. The route is unauthenticated by design, so without this a
 * script can try the passphrase a few thousand times a second. Per-process
 * memory is enough: the editor is a single-operator, short-lived tool, and the
 * frontend runs as one container.
 */
const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 5;

function rateLimited(bucket: string): boolean {
  const now = Date.now();
  const entry = attempts.get(bucket);
  if (!entry || now - entry.first > WINDOW_MS) {
    attempts.set(bucket, { count: 1, first: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

/** Timing-safe compare so the passphrase can't be recovered byte-by-byte. */
function passphraseOk(given: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(PASSPHRASE);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface SaveResult {
  ok: boolean;
  message: string;
}

export async function saveContentAction(
  locale: string,
  passphrase: string,
  payload: string,
): Promise<SaveResult> {
  if (rateLimited("global")) {
    return { ok: false, message: "Too many attempts. Wait a minute and retry." };
  }

  if (!passphraseOk(passphrase)) {
    return { ok: false, message: "Wrong password." };
  }

  if (!EDITABLE_LOCALES.includes(locale as EditableLocale)) {
    return { ok: false, message: `Unknown locale "${locale}".` };
  }

  let parsed: MarketingContent;
  try {
    parsed = JSON.parse(payload) as MarketingContent;
  } catch (err) {
    // The editor posts JSON it built itself, so this is a corrupted-payload
    // guard rather than a user-facing validation path.
    return {
      ok: false,
      message: `Invalid JSON: ${err instanceof Error ? err.message : "parse failed"}`,
    };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, message: "Payload must be a JSON object." };
  }

  try {
    await saveContent(locale as EditableLocale, parsed);
  } catch (err) {
    return {
      ok: false,
      message: `Write failed: ${err instanceof Error ? err.message : "unknown error"}`,
    };
  }

  // Purge the cached render of the public pages so the next request rebuilds
  // from the file just written. Without this they keep serving the previously
  // cached HTML and the edit appears to have done nothing.
  //
  // Scoped to the marketing routes on purpose. `revalidatePath("/", "layout")`
  // would invalidate the ROOT layout — every dashboard route included — which
  // throws away caches this edit has nothing to do with and forces the client
  // to reconcile the root <html> element it had no reason to touch.
  // Both locales: every marketing page now has an English URL and an `/ar`
  // twin, and revalidating only the English one leaves the Arabic page serving
  // the pre-edit copy until its own window elapses — the edit would look like
  // it half-worked, which is worse than not working.
  for (const route of PUBLIC_ROUTES) {
    revalidatePath(route.path);
    revalidatePath(localizedHref(route.path, "ar"));
  }

  return {
    ok: true,
    message:
      locale === "ru"
        ? "Saved. Russian is stored but not rendered yet (site locales are en/ar)."
        : "Saved. Reload the public page to see it live.",
  };
}
