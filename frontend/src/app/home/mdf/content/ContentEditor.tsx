"use client";

import * as React from "react";
import { saveContentAction } from "./actions";
import {
  required,
  reportValidation,
  validateValues,
  type FormSchema,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import type { MarketingContent } from "@/lib/marketing/content";

interface ContentValues extends Record<string, unknown> {
  passphrase: string;
}

const CONTENT_SCHEMA: FormSchema<ContentValues> = {
  passphrase: { label: "Password", rules: [required()] },
};

/**
 * Recursive editor over the marketing content tree. It walks whatever shape the
 * JSON has, so keys added by a future deploy appear here automatically — there
 * is no field list to keep in sync with the content type.
 *
 * `slug` and `href` are rendered read-only: they are routing identifiers, not
 * copy, and editing them would break links and the sitemap.
 */

const LOCALES = ["en", "ar", "ru"] as const;
type EditableLocale = (typeof LOCALES)[number];

const LOCALE_LABEL: Record<EditableLocale, string> = {
  en: "English",
  ar: "العربية",
  ru: "Русский",
};

const STRUCTURAL_KEYS = new Set(["slug", "href"]);
const RTL: Partial<Record<EditableLocale, boolean>> = { ar: true };

type Tree = Record<string, unknown>;

/** Immutably set `value` at `path` inside a nested object/array tree. */
function setAtPath(root: unknown, path: (string | number)[], value: string): unknown {
  if (path.length === 0) return value;
  const [head, ...rest] = path;
  if (Array.isArray(root)) {
    const copy = [...root];
    copy[head as number] = setAtPath(copy[head as number], rest, value);
    return copy;
  }
  const obj = root as Tree;
  return { ...obj, [head as string]: setAtPath(obj[head as string], rest, value) };
}

function labelFor(key: string | number): string {
  if (typeof key === "number") return `#${key + 1}`;
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

function Field({
  path,
  value,
  rtl,
  readOnly,
  onChange,
}: {
  path: (string | number)[];
  value: string;
  rtl: boolean;
  readOnly: boolean;
  onChange: (path: (string | number)[], next: string) => void;
}) {
  const id = path.join(".");
  // Long copy gets a textarea; short labels stay single-line so the page does
  // not become a wall of oversized boxes.
  const multiline = value.length > 70;

  const shared = {
    id,
    value,
    readOnly,
    dir: rtl ? ("rtl" as const) : ("ltr" as const),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(path, e.target.value),
    className: `w-full rounded-md border px-3 py-2 text-sm outline-none transition
      ${
        readOnly
          ? "cursor-not-allowed border-neutral-200 bg-neutral-100 text-neutral-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400"
          : "border-neutral-300 bg-white text-neutral-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:ring-blue-900"
      }`,
  };

  return (
    <div className="mb-3">
      <label
        htmlFor={id}
        className="mb-1 block font-mono text-[11px] text-neutral-500 dark:text-neutral-400"
      >
        {id}
        {readOnly && " (locked — routing)"}
      </label>
      {multiline ? (
        <textarea {...shared} rows={Math.min(8, Math.ceil(value.length / 80) + 1)} />
      ) : (
        <input type="text" {...shared} />
      )}
    </div>
  );
}

function Node({
  node,
  path,
  rtl,
  onChange,
}: {
  node: unknown;
  path: (string | number)[];
  rtl: boolean;
  onChange: (path: (string | number)[], next: string) => void;
}) {
  if (typeof node === "string") {
    const key = path[path.length - 1];
    return (
      <Field
        path={path}
        value={node}
        rtl={rtl}
        readOnly={typeof key === "string" && STRUCTURAL_KEYS.has(key)}
        onChange={onChange}
      />
    );
  }

  if (Array.isArray(node)) {
    return (
      <div className="space-y-2">
        {node.map((item, i) => (
          <div
            key={i}
            className="rounded-md border border-neutral-200 p-3 dark:border-neutral-700"
          >
            <div className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              {labelFor(i)}
            </div>
            <Node node={item} path={[...path, i]} rtl={rtl} onChange={onChange} />
          </div>
        ))}
      </div>
    );
  }

  if (node && typeof node === "object") {
    return (
      <div className="space-y-2">
        {Object.entries(node as Tree).map(([key, child]) => {
          const isLeaf = typeof child === "string";
          if (isLeaf) {
            return (
              <Node
                key={key}
                node={child}
                path={[...path, key]}
                rtl={rtl}
                onChange={onChange}
              />
            );
          }
          return (
            <details
              key={key}
              open={path.length === 0}
              className="rounded-md border border-neutral-200 dark:border-neutral-700"
            >
              <summary className="cursor-pointer bg-neutral-50 px-3 py-2 text-sm font-semibold text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100">
                {labelFor(key)}
              </summary>
              <div className="p-3">
                <Node
                  node={child}
                  path={[...path, key]}
                  rtl={rtl}
                  onChange={onChange}
                />
              </div>
            </details>
          );
        })}
      </div>
    );
  }

  return null;
}

export function ContentEditor({
  initial,
}: {
  initial: Record<string, MarketingContent>;
}) {
  const [data, setData] = React.useState(initial);
  const [locale, setLocale] = React.useState<EditableLocale>("en");
  const [passphrase, setPassphrase] = React.useState("");
  /** Set when the password was rejected or missing — outlines the box red. */
  const [passphraseInvalid, setPassphraseInvalid] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [filter, setFilter] = React.useState("");

  // Tracks which locales have edits so the operator cannot silently lose work by
  // switching tabs and saving only the visible one.
  const [dirty, setDirty] = React.useState<Set<string>>(new Set());

  const handleChange = React.useCallback(
    (path: (string | number)[], next: string) => {
      setData((prev) => ({
        ...prev,
        [locale]: setAtPath(prev[locale], path, next) as MarketingContent,
      }));
      setDirty((prev) => new Set(prev).add(locale));
    },
    [locale],
  );

  async function handleSave() {
    // Same shape as every other form: the reason goes to a toast, the offending
    // control goes red, and focus lands on it.
    const found = validateValues(CONTENT_SCHEMA, { passphrase });
    setPassphraseInvalid(found.length > 0);
    if (!reportValidation(found)) return;

    setSaving(true);
    const result = await saveContentAction(
      locale,
      passphrase,
      JSON.stringify(data[locale]),
    );
    setSaving(false);

    if (!result.ok) {
      // The action's only failure modes are a wrong password and a write that
      // did not land; both are worth outlining the one control the operator
      // can actually change.
      setPassphraseInvalid(true);
      notify.error(result.message, { title: `Save ${LOCALE_LABEL[locale]}` });
      return;
    }

    setPassphraseInvalid(false);
    notify.success(result.message);
    setDirty((prev) => {
      const next = new Set(prev);
      next.delete(locale);
      return next;
    });
  }

  const current = data[locale];
  const rtl = Boolean(RTL[locale]);

  // Filtering narrows to top-level sections; the tree below stays intact so a
  // partially-typed filter can never hide a field that is about to be saved.
  const sections = Object.entries(current as unknown as Tree).filter(([key]) =>
    filter ? key.toLowerCase().includes(filter.toLowerCase()) : true,
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 text-neutral-900 dark:text-neutral-100">
      <header className="mb-6">
        <h1 className="text-2xl font-bold">Marketing content editor</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Edits the public pages only (home, services, about, contact, FAQ, terms,
          privacy). The dashboard is unaffected. Saving writes the selected
          language and refreshes the live pages.
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {LOCALES.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => {
              setLocale(l);
              // A rejected password is about the password, not the locale, so
              // it survives the switch — but the red outline should not follow
              // the operator into a tab they have not tried to save yet.
              setPassphraseInvalid(false);
            }}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              l === locale
                ? "bg-blue-600 text-white"
                : "bg-neutral-200 text-neutral-700 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-600"
            }`}
          >
            {LOCALE_LABEL[l]}
            {dirty.has(l) && " •"}
          </button>
        ))}
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter sections…"
          className="ml-auto w-48 rounded-md border border-neutral-300 px-3 py-1.5 text-sm dark:border-neutral-600 dark:bg-neutral-900"
        />
      </div>

      {locale === "ru" && (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          Russian is stored but not rendered yet — the site currently serves
          English and Arabic only.
        </p>
      )}

      {dirty.size > 0 && (
        <p className="mb-4 rounded-md border border-blue-300 bg-blue-50 px-3 py-2 text-sm text-blue-900 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-200">
          Unsaved changes in: {[...dirty].map((l) => LOCALE_LABEL[l as EditableLocale]).join(", ")}. Save each language separately.
        </p>
      )}

      <div className="space-y-2">
        {sections.map(([key, child]) => (
          <details
            key={key}
            className="rounded-md border border-neutral-300 dark:border-neutral-600"
          >
            <summary className="cursor-pointer bg-neutral-100 px-3 py-2 font-semibold dark:bg-neutral-800">
              {labelFor(key)}
            </summary>
            <div className="p-3">
              <Node node={child} path={[key]} rtl={rtl} onChange={handleChange} />
            </div>
          </details>
        ))}
      </div>

      {/* Sticky so the password + save stay reachable in a very long form. */}
      <div className="sticky bottom-0 mt-6 flex flex-wrap items-center gap-3 border-t border-neutral-300 bg-white/95 py-4 backdrop-blur dark:border-neutral-600 dark:bg-neutral-950/95">
        <div data-field="passphrase">
          <input
            type="password"
            value={passphrase}
            onChange={(e) => {
              setPassphrase(e.target.value);
              setPassphraseInvalid(false);
            }}
            placeholder="Password"
            autoComplete="off"
            aria-invalid={passphraseInvalid ? true : undefined}
            aria-label="Password"
            className={`w-56 rounded-md border px-3 py-2 text-sm dark:bg-neutral-900 ${
              passphraseInvalid
                ? "border-red-600 ring-2 ring-red-600/35 dark:border-red-500"
                : "border-neutral-300 dark:border-neutral-600"
            }`}
          />
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? "Saving…" : `Save ${LOCALE_LABEL[locale]}`}
        </button>
      </div>
    </div>
  );
}
