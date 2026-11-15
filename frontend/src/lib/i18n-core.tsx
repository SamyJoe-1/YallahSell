"use client";

/**
 * Locale plumbing WITHOUT the dictionaries.
 *
 * Split out of `i18n.tsx` because that file carries ~2,000 lines of dashboard
 * strings (both languages) and everything that imported it — including the
 * public marketing shell, which only ever reads `locale` — shipped all of them.
 * On the public home page that was the single largest first-party chunk.
 *
 * The context, hook, and provider logic live here once; `i18n.tsx` (dashboard)
 * and `LiteLocaleProvider` (marketing) differ only in the `t` they plug in.
 * See `i18n.tsx` for the two-sources-of-truth rationale (URL vs stored).
 */
import * as React from "react";
import { readClientPref, writeClientPref } from "./client-prefs";
import type { MessageKey } from "./i18n";

export type Locale = "en" | "ar";

export const LOCALE_KEY = "cs-locale";

export function isRtl(locale: Locale): boolean {
  return locale === "ar";
}

function readStoredLocale(): Locale {
  if (typeof window === "undefined") return "en";
  // Cross-property cookie first (shared with the catalog), localStorage mirror
  // as fallback — see lib/client-prefs.ts.
  return readClientPref(LOCALE_KEY) === "ar" ? "ar" : "en";
}

/**
 * The translate function.
 *
 * `vars` interpolates `{name}` placeholders. Without it every caller formats
 * its own strings, which in an RTL-capable app means the Arabic word order is
 * decided by JavaScript concatenation instead of by the translator — the exact
 * thing a message catalogue exists to prevent.
 */
export type Translate = (
  key: MessageKey,
  vars?: Record<string, string | number>,
) => string;

interface I18nContextValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  t: Translate;
  setLocale: (locale: Locale) => void;
}

const I18nContext = React.createContext<I18nContextValue | null>(null);

export function LocaleProviderBase({
  children,
  forcedLocale,
  makeT,
}: {
  children: React.ReactNode;
  /**
   * Pins the locale to the URL instead of localStorage.
   *
   * The public site serves Arabic from `/ar/*`, and on those routes the URL is
   * the truth: a visitor who arrives from a search result at `/ar/about` must
   * see Arabic no matter what a previous session stored, or the page they
   * landed on is not the page that was indexed. `setLocale` still writes the
   * preference through, so the choice survives into the dashboard (which has
   * no locale URLs and reads localStorage as before).
   */
  forcedLocale?: Locale;
  makeT: (locale: Locale) => Translate;
}) {
  const [stored, setLocaleState] = React.useState<Locale>(readStoredLocale);
  const locale = forcedLocale ?? stored;

  /*
    Re-assert lang/dir after hydration. The pre-paint script in the root layout
    sets them before first paint, but React reconciles <html lang="en"> during
    hydration and clobbers both — leaving Arabic text laid out LTR on every
    refresh. This syncs the DOM to the provider's locale, which is the only
    place that knows the truth.
  */
  React.useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl(locale) ? "rtl" : "ltr";
  }, [locale]);

  const setLocale = React.useCallback((next: Locale) => {
    setLocaleState(next);
    // Under `forcedLocale` this only records the preference — the rendered
    // locale changes when the caller navigates to the other URL.
    document.documentElement.lang = next;
    document.documentElement.dir = isRtl(next) ? "rtl" : "ltr";
    writeClientPref(LOCALE_KEY, next);
  }, []);

  const value = React.useMemo<I18nContextValue>(
    () => ({
      locale,
      dir: isRtl(locale) ? "rtl" : "ltr",
      t: makeT(locale),
      setLocale,
    }),
    [locale, setLocale, makeT],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Public-site provider: locale + dir only. `t` echoes the key (marketing copy
 * comes from the content store, never the dashboard catalogue). */
const echoT = (): Translate => (key) => key;

export function LiteLocaleProvider({
  children,
  forcedLocale,
}: {
  children: React.ReactNode;
  forcedLocale?: Locale;
}) {
  return (
    <LocaleProviderBase forcedLocale={forcedLocale} makeT={echoT}>
      {children}
    </LocaleProviderBase>
  );
}

/** Like `useI18n`, but null outside a provider — for shared primitives
 * (Modal) that also render on public pages with no dashboard catalogue. */
export function useOptionalI18n(): I18nContextValue | null {
  return React.useContext(I18nContext);
}

export function useI18n(): I18nContextValue {
  const ctx = React.useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <LocaleProvider>");
  return ctx;
}
