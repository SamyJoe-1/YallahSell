"use client";

/**
 * Unsaved form values, on this browser's disk, for every dashboard form.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE PROBLEM THIS EXISTS FOR
 * ─────────────────────────────────────────────────────────────────────────────
 * A create dialog is a modal over a table. Click the backdrop, press Escape,
 * or hit the wrong key, and every field is gone — with no warning and nothing
 * to undo. On a form like the country dialog that is thirteen inputs of
 * retyping for one misplaced click. `ProductForm` already solved this for
 * itself (`lib/product-draft.ts`); this is the same guarantee, generalised, so
 * it does not have to be re-solved per dialog.
 *
 * WHY NOT `beforeunload`: an unload handler is skipped on a crash, a tab kill,
 * and on mobile backgrounding — exactly the moments the work is worth most. And
 * it does not fire at all for the case that actually hurts here, which is the
 * modal closing while the page stays put. Writing on a debounce means the worst
 * case is losing the last ~400ms.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY A TTL, AND WHY IT IS AN HOUR
 * ─────────────────────────────────────────────────────────────────────────────
 * A draft is protection against an ACCIDENT, not a second database. Kept
 * forever it becomes a hazard: open the create dialog next week and it is
 * pre-filled with something you abandoned and have no memory of, which is worse
 * than an empty form because it looks deliberate. An hour covers "I closed it
 * by mistake", "I went to check a number", and "I got pulled into a call",
 * without covering "that was last Tuesday".
 *
 * Measured from the LAST WRITE, not the first — a form actively being edited
 * keeps renewing its own hour.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EVERY ENTRY POINT IS DEFENSIVE
 * ─────────────────────────────────────────────────────────────────────────────
 * `localStorage` is not a guaranteed API: it throws on access in some privacy
 * modes, throws `QuotaExceededError` when full, and can hold whatever an older
 * build of this app — or another tab, or an extension — left behind. A draft is
 * a convenience and must NEVER be the reason a form fails to open, so every
 * failure degrades to "no draft" and a malformed blob is deleted rather than
 * replayed into a form.
 */

/**
 * Bumped when the envelope below changes shape, OR when what is stored inside
 * it stops being readable by the current build. Mismatches are dropped.
 *
 * v1 → v2: v1 wrote `Set` values through a plain `JSON.stringify`, which turned
 * them into `{}` — see the encoder below. Those drafts cannot be repaired on
 * read (the contents are simply gone) and restoring one crashes any form that
 * calls `.has()` on the result. They have to be discarded, not revived, and a
 * version bump is the mechanism that does it for everyone who already has one
 * sitting on disk.
 */
const ENVELOPE_VERSION = 2;

/** One hour, from the last keystroke. See the docblock. */
export const DRAFT_TTL_MS = 60 * 60 * 1000;

interface Envelope<V> {
  v: number;
  /** ISO timestamp of the last write. The TTL is measured from here. */
  savedAt: string;
  /**
   * Optional fingerprint of the SERVER ROW this draft was started against —
   * in practice the row's `updatedAt`.
   *
   * On an edit form this is the difference between a helpful restore and
   * silent data loss: if somebody else saved that row while the draft sat on
   * disk, replaying the draft would quietly revert their change. A version
   * that no longer matches means the draft describes a row that no longer
   * exists in that shape, so it is dropped.
   */
  version?: string;
  values: V;
}

/** Namespaced so a draft can never be confused with another feature's key. */
function storageKey(key: string): string {
  return `form-draft:${key}`;
}

/* ── Set / Map / Date survive the round trip ──────────────────────────────
 *
 * `JSON.stringify(new Set(["a"]))` is `"{}"`. Not an error, not a warning —
 * the contents are silently dropped and what comes back is a plain object. So
 * a form holding `roleIds: Set<string>` (users) or `permissionIds: Set<string>`
 * (roles) wrote an empty object to disk, restored it, and then threw
 * `roleIds.has is not a function` on the next render, taking the whole dialog
 * down with it.
 *
 * Fixed HERE rather than by asking each form to declare a serializer, because
 * "remember to add your custom encoder" is exactly the kind of per-form
 * ceremony that gets skipped — and the failure is not a compile error, it is a
 * crash on somebody's unsaved work weeks later.
 *
 * The replacer reads `this[key]` rather than its `value` argument on purpose:
 * `JSON.stringify` calls `toJSON()` BEFORE handing the value to the replacer,
 * so a `Date` would already have collapsed to a string by then and could never
 * be tagged. `this[key]` is the original.
 */

interface Tagged {
  __draft: "Set" | "Map" | "Date";
  v: unknown;
}

function draftReplacer(this: unknown, key: string, value: unknown): unknown {
  const raw = (this as Record<string, unknown> | undefined)?.[key];
  if (raw instanceof Set) return { __draft: "Set", v: [...raw] } satisfies Tagged;
  if (raw instanceof Map) return { __draft: "Map", v: [...raw] } satisfies Tagged;
  if (raw instanceof Date) return { __draft: "Date", v: raw.toISOString() } satisfies Tagged;
  return value;
}

function draftReviver(_key: string, value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const tag = (value as Partial<Tagged>).__draft;
  // Revived bottom-up by JSON.parse, so nested collections are already whole
  // by the time their container is rebuilt.
  if (tag === "Set") return new Set((value as Tagged).v as unknown[]);
  if (tag === "Map") return new Map((value as Tagged).v as Array<[unknown, unknown]>);
  if (tag === "Date") return new Date((value as Tagged).v as string);
  return value;
}

/**
 * The canonical encoding of a single form value.
 *
 * Exported because "has this changed since the seed?" has to be asked with the
 * SAME encoder that writes the draft. Compared with a plain `JSON.stringify`,
 * every `Set` collapses to `"{}"` and two different role selections look
 * identical — so a real edit would be judged unchanged and its draft thrown
 * away.
 */
export function encodeDraftValue(value: unknown): string {
  return JSON.stringify({ v: value }, draftReplacer);
}

/**
 * The stored values for this key, or null.
 *
 * Returns null — never throws — for: no storage, no entry, unparseable JSON,
 * wrong envelope version, expired TTL, a version mismatch, or a shape that is
 * not an envelope. That last case matters more than it looks: `JSON.parse` of
 * `"null"`, `"7"` or `"[]"` all succeed, and spreading any of them into a
 * form's state is a blank dialog.
 */
export function readFormDraft<V>(
  key: string,
  options: { ttlMs?: number; version?: string } = {},
): V | null {
  if (typeof window === "undefined") return null;
  const { ttlMs = DRAFT_TTL_MS, version } = options;

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(storageKey(key));
  } catch {
    // Storage access denied outright (Safari private mode, blocked cookies).
    return null;
  }
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw, draftReviver);
    if (!isEnvelope<V>(parsed)) {
      clearFormDraft(key);
      return null;
    }
    const age = Date.now() - Date.parse(parsed.savedAt);
    // `Number.isNaN` covers a savedAt that survived the shape check but is not
    // a real date; a draft whose age cannot be computed is not one to trust.
    if (Number.isNaN(age) || age > ttlMs) {
      clearFormDraft(key);
      return null;
    }
    // Compared only when BOTH sides have one. A caller that does not track a
    // row version (every create form) must not have its drafts thrown away.
    if (version !== undefined && parsed.version !== undefined && parsed.version !== version) {
      clearFormDraft(key);
      return null;
    }
    return parsed.values;
  } catch {
    clearFormDraft(key);
    return null;
  }
}

/**
 * Persist the values.
 *
 * A write failure is deliberately silent. The two realistic causes are a full
 * quota and a storage-disabled browser, and neither is something the person
 * mid-sentence in this form can act on — an error toast on every keystroke
 * would be worse than the lost draft. The form is unaffected either way; its
 * state lives in React.
 */
export function writeFormDraft<V>(
  key: string,
  values: V,
  options: { version?: string } = {},
): void {
  if (typeof window === "undefined") return;
  const envelope: Envelope<V> = {
    v: ENVELOPE_VERSION,
    savedAt: new Date().toISOString(),
    version: options.version,
    values,
  };
  try {
    window.localStorage.setItem(
      storageKey(key),
      JSON.stringify(envelope, draftReplacer),
    );
  } catch {
    // Quota or denied access — see above.
  }
}

export function clearFormDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(key));
  } catch {
    // Nothing to do and nothing worth reporting.
  }
}

/**
 * Drop every expired draft in one pass.
 *
 * Without this, an abandoned draft occupies its slot until someone happens to
 * reopen that exact form — so a browser accumulates dead entries for dialogs
 * the user never returns to, and `QuotaExceededError` eventually starts
 * silently discarding the LIVE ones. Cheap enough to run once per session:
 * this app writes drafts in the tens, not the thousands.
 */
export function purgeExpiredDrafts(ttlMs = DRAFT_TTL_MS): void {
  if (typeof window === "undefined") return;
  try {
    const store = window.localStorage;
    const doomed: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const full = store.key(i);
      if (!full?.startsWith("form-draft:")) continue;
      const raw = store.getItem(full);
      if (!raw) continue;
      let stale = true;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isEnvelope(parsed)) {
          const age = Date.now() - Date.parse(parsed.savedAt);
          stale = Number.isNaN(age) || age > ttlMs;
        }
      } catch {
        // Unparseable is stale by definition.
      }
      // Collected first, removed after: mutating localStorage inside its own
      // index loop reshuffles the keys and skips entries.
      if (stale) doomed.push(full);
    }
    for (const k of doomed) store.removeItem(k);
  } catch {
    // Storage unavailable — there is nothing to purge.
  }
}

/** Structural check, not a cast. Only what `readFormDraft` actually reads. */
function isEnvelope<V>(v: unknown): v is Envelope<V> {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    e.v === ENVELOPE_VERSION &&
    typeof e.savedAt === "string" &&
    (e.version === undefined || typeof e.version === "string") &&
    typeof e.values === "object" &&
    e.values !== null
  );
}
