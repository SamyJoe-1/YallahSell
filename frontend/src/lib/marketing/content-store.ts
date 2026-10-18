import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { type MarketingContent } from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";
import type { Locale } from "@/lib/i18n";

/**
 * Runtime content store for the PUBLIC marketing pages only.
 *
 * Server-side only: it touches `node:fs`. There is no `server-only` guard
 * because that package is not a dependency here and adding one needs sign-off,
 * so keep this module out of any file carrying "use client".
 *
 * Why this exists: the bundled `src/content/marketing/*.json` is compiled into
 * the build, so editing it on a running server changes nothing. This store adds
 * a runtime layer that is read on the server per request and merged OVER the
 * bundled defaults, so an edit can take effect without a rebuild.
 *
 * Deliberately NOT used by the dashboard — that keeps its own i18n
 * (`lib/i18n.tsx`) and is unaffected by anything written here.
 *
 * ── Why merge instead of replace ────────────────────────────────────────────
 * The overrides file is layered on top of the bundled JSON rather than
 * replacing it. That is what kills the drift problem: when a deploy adds new
 * copy keys, those keys come from the (current) bundled defaults, while the
 * operator's older overrides keep applying only to the keys they actually
 * edited. A stale overrides file can never blank out a newly shipped string.
 *
 * ── Durability ──────────────────────────────────────────────────────────────
 * CONTENT_DATA_DIR must point at a mounted volume in production. The frontend
 * container's own filesystem is ephemeral: without a volume, every
 * `docker compose up --build` silently discards every edit made here.
 */

/** Locales the editor can write. `ru` is stored but not rendered — `Locale` is still en|ar. */
export const EDITABLE_LOCALES = ["en", "ar", "ru"] as const;
export type EditableLocale = (typeof EDITABLE_LOCALES)[number];

const DATA_DIR =
  process.env.CONTENT_DATA_DIR ?? path.join(process.cwd(), ".content-data");

function overridePath(locale: EditableLocale): string {
  return path.join(DATA_DIR, `${locale}.json`);
}

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/**
 * Overlay `override` on `base`. Objects recurse; arrays merge element-wise so a
 * newly shipped list entry survives an older override; primitives are taken
 * from the override only when the types agree (a malformed file degrades to the
 * default value rather than rendering `[object Object]` on the home page).
 */
function deepMerge<T>(base: T, override: Json | undefined): T {
  if (override === undefined || override === null) return base;

  if (Array.isArray(base)) {
    if (!Array.isArray(override)) return base;
    return base.map((item, i) => deepMerge(item, override[i])) as T;
  }

  if (typeof base === "object" && base !== null) {
    if (typeof override !== "object" || Array.isArray(override)) return base;
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const key of Object.keys(base as Record<string, unknown>)) {
      out[key] = deepMerge(
        (base as Record<string, unknown>)[key],
        (override as Record<string, Json>)[key],
      );
    }
    return out as T;
  }

  // Primitive: only accept a same-typed replacement.
  return (typeof override === typeof base ? (override as T) : base);
}

async function readOverride(locale: EditableLocale): Promise<Json | undefined> {
  try {
    const raw = await fs.readFile(overridePath(locale), "utf8");
    return JSON.parse(raw) as Json;
  } catch {
    // Missing file is the normal cold state; unparseable JSON must not take the
    // public site down, so both degrade to the bundled defaults.
    return undefined;
  }
}

/** The bundled, build-time copy for a locale — the floor the site can never fall below. */
export function defaultsFor(locale: EditableLocale): MarketingContent {
  // `ru` has no rendered counterpart yet; English is its structural template.
  return MARKETING[(locale === "ru" ? "en" : locale) as Locale];
}

/**
 * Effective content for one locale: bundled defaults + stored overrides.
 * `cache()` collapses repeat calls within a single render pass to one read.
 */
export const getContent = cache(
  async (locale: EditableLocale): Promise<MarketingContent> => {
    const override = await readOverride(locale);
    return deepMerge(defaultsFor(locale), override);
  },
);

/** Effective content for every rendered locale, shaped for the client provider. */
export const getRenderedContent = cache(
  async (): Promise<Record<Locale, MarketingContent>> => {
    const [en, ar] = await Promise.all([getContent("en"), getContent("ar")]);
    return { en, ar };
  },
);

/**
 * The slice the SHARED marketing layout serializes into every public page's
 * HTML. `legal` (~55 KB across both locales — privacy, terms, refund) and
 * `seo` (server-only metadata) are two thirds of the full object and are read
 * by nothing on the other pages, yet they were parsed and hydrated on all of
 * them. Legal pages re-supply the full content through `FullContentBoundary`.
 */
export const getSlimContent = cache(
  async (): Promise<Record<Locale, MarketingContent>> => {
    const full = await getRenderedContent();
    const slim = (c: MarketingContent): MarketingContent =>
      ({ ...c, legal: undefined, seo: undefined }) as unknown as MarketingContent;
    return { en: slim(full.en), ar: slim(full.ar) };
  },
);

/** Raw stored override for the editor — defaults when nothing has been saved yet. */
export async function getEditableContent(
  locale: EditableLocale,
): Promise<MarketingContent> {
  return getContent(locale);
}

const BACKUP_DIR = path.join(DATA_DIR, "backups");

/** Backups kept per locale. Each save is small (a few KB); 50 is generous headroom. */
const MAX_BACKUPS_PER_LOCALE = 50;

/**
 * Copy the just-written file into `backups/` with a timestamped name, then
 * prune older backups for that locale beyond the retention cap.
 *
 * Runs on every save, in-process — no cron, no external job. A bad save (or a
 * future infra mistake against the live file) is always one `docker cp` away
 * from a good prior version instead of being the only copy that ever existed.
 * Failure here must never fail the save itself: the override write already
 * succeeded and is the thing the editor is waiting on.
 */
async function writeBackup(locale: EditableLocale, raw: string): Promise<void> {
  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    await fs.writeFile(path.join(BACKUP_DIR, `${locale}.${stamp}.json`), raw, "utf8");

    const entries = await fs.readdir(BACKUP_DIR);
    const prefix = `${locale}.`;
    const forLocale = entries.filter((f) => f.startsWith(prefix)).sort();
    const excess = forLocale.length - MAX_BACKUPS_PER_LOCALE;
    if (excess > 0) {
      await Promise.all(
        forLocale.slice(0, excess).map((f) => fs.unlink(path.join(BACKUP_DIR, f))),
      );
    }
  } catch (err) {
    console.error(`[content-store] backup write failed for locale "${locale}":`, err);
  }
}

/** Persist a full content object for one locale. Atomic: never leaves a half-written file. */
export async function saveContent(
  locale: EditableLocale,
  content: MarketingContent,
): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const target = overridePath(locale);
  const raw = JSON.stringify(content, null, 2) + "\n";
  // Same-directory temp + rename, so a crash mid-write cannot leave the public
  // site reading a truncated file.
  const tmp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(tmp, raw, "utf8");
  await fs.rename(tmp, target);
  await writeBackup(locale, raw);
}
