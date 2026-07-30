import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { MARKETING, type MarketingContent } from "@/lib/marketing/content";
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

/** Raw stored override for the editor — defaults when nothing has been saved yet. */
export async function getEditableContent(
  locale: EditableLocale,
): Promise<MarketingContent> {
  return getContent(locale);
}

/** Persist a full content object for one locale. Atomic: never leaves a half-written file. */
export async function saveContent(
  locale: EditableLocale,
  content: MarketingContent,
): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const target = overridePath(locale);
  // Same-directory temp + rename, so a crash mid-write cannot leave the public
  // site reading a truncated file.
  const tmp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(content, null, 2) + "\n", "utf8");
  await fs.rename(tmp, target);
}
