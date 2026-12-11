"use client";

import * as React from "react";
import { Select, type SelectOption } from "@/components/ui/Select";

/**
 * The form vocabulary every CRUD dialog and page speaks.
 *
 * Same contract as `components/table`: a section supplies FIELDS, not markup.
 * Adding "Categories" should be a list of field descriptors and a save call —
 * not another hand-rolled `<input className="h-10 w-full rounded-...">`, which
 * is what the Countries dialog had and why its inputs drifted from every other
 * screen's.
 *
 * Everything here is deliberately uncontrolled-looking but controlled: the
 * parent owns the values object, these components own the presentation and the
 * error slot. That keeps validation state in ONE place (`useEntityForm`) rather
 * than scattered across a dozen `useState`s per dialog.
 */

/** Shared input chrome. One definition — the reason fields look identical. */
export const fieldClass =
  "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] " +
  "bg-[var(--surface)] px-3 text-sm text-[var(--text-strong)] " +
  "placeholder:text-[var(--text-muted)] " +
  "focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)] " +
  "disabled:cursor-not-allowed disabled:opacity-60";

/**
 * The invalid state, as a CLASS on the control rather than text under it.
 *
 * The message itself is spoken by the toast and kept sr-only in the DOM (see
 * FieldShell); what stays on screen is this outline. It is a border AND a ring
 * because a border-colour change alone is roughly a 1px cue that fails at a
 * glance on a dense form — and, for the ~8% of men with a red/green deficiency,
 * a colour cue with no second signal is no cue at all. The ring gives it
 * weight; the toast gives it words.
 */
export const invalidClass =
  "!border-danger ring-2 ring-danger/35 focus:!border-danger focus:ring-danger/50";

/** Control chrome for a field that may be flagged. Use everywhere. */
export function controlClass(invalid?: boolean, extra = ""): string {
  return `${fieldClass}${invalid ? ` ${invalidClass}` : ""}${extra ? ` ${extra}` : ""}`;
}

export interface FieldShellProps {
  label: string;
  /**
   * Why this field is invalid.
   *
   * Rendered `sr-only` — it occupies no space and moves no layout, but a
   * screen-reader user still hears which field is wrong and why. Sighted users
   * get the red outline plus the toast the form raised; a visible "Required"
   * under the control is exactly the pattern this replaced.
   */
  error?: string | null;
  hint?: string;
  required?: boolean;
  /**
   * Flag the control red. Normally comes straight from `form.field(key)`;
   * defaults to "there is an error" so a caller passing only `error` still
   * gets the outline.
   */
  invalid?: boolean;
  /**
   * Field key. Rendered as `data-field`, which is how `useEntityForm` finds
   * the control to focus and scroll to when validation fails.
   */
  name?: string;
  /** Span both columns of the two-column grid. */
  wide?: boolean;
  children: React.ReactNode;
  /**
   * Rendered on the SAME row as the label, pushed to the end — for a small
   * control that belongs with the field's title rather than in its body (e.g.
   * `MediaInput`'s upload/URL mode toggle). Only safe on a `group` shell: a
   * `<label>` would forward clicks on it to the first input.
   */
  labelRight?: React.ReactNode;
  htmlFor?: string;
  /**
   * Render a labelled GROUP instead of a `<label>`.
   *
   * Set it when the field contains more than one thing you can click. A
   * `<label>` with no `htmlFor` implicitly targets the FIRST labelable element
   * inside it, and the browser forwards any click in the label — on the caption,
   * the hint, the whitespace, a nested button — to that one element as the
   * label's default action.
   *
   * For a single input that is exactly right: clicking the caption focuses the
   * box. For a composite field it is a trap, and `MediaInput` is where it bit —
   * its mode-toggle button sits before its file input, so every click in the
   * field flipped drag-and-drop into URL mode instead of doing what was clicked.
   *
   * `stopPropagation` in a React handler does NOT fix that: React 17+ listens at
   * the root container, so by the time a React handler runs the native event has
   * already bubbled through the label and its activation behaviour has already
   * fired. The wrapper element itself has to stop being a label.
   */
  group?: boolean;
}

/**
 * Label + control + error, in the order a screen reader should meet them.
 *
 * The error lives in a slot that is always present in the layout when set, so
 * a failed submit does not reflow the whole form and move the button out from
 * under the user's cursor.
 */
export function FieldShell({
  label,
  error,
  hint,
  required,
  invalid,
  name,
  wide,
  children,
  labelRight,
  htmlFor,
  group,
}: FieldShellProps) {
  const className = `flex flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`;
  const flagged = invalid ?? Boolean(error);
  const caption =
    label || labelRight ? (
      <span className="flex min-h-[1.25rem] items-center justify-between gap-2">
        <span
          className={`text-xs font-semibold uppercase tracking-wide ${
            flagged ? "text-danger" : "text-[var(--text-body)]"
          }`}
        >
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
        </span>
        {labelRight}
      </span>
    ) : null;
  const body = (
    <>
      {caption}
      {children}
      {/* The hint survives an error — it usually says what a VALID value looks
          like, which is the most useful thing on screen at that moment. */}
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
      {error && (
        // `sr-only`: absolutely positioned, 1px, clipped. It contributes no
        // height, so flagging a field never reflows the form and never moves
        // the Save button out from under the user's cursor.
        <span role="alert" className="sr-only">
          {error}
        </span>
      )}
    </>
  );

  // `role="group"` + `aria-label` keeps the caption announced with its contents
  // for assistive tech, which is what the <label> was buying — without the
  // click-forwarding that comes with it.
  if (group) {
    return (
      <div role="group" aria-label={label} data-field={name} className={className}>
        {body}
      </div>
    );
  }

  return (
    <label htmlFor={htmlFor} data-field={name} className={className}>
      {body}
    </label>
  );
}

export interface TextFieldProps extends Omit<FieldShellProps, "children"> {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** `decimal` gets the numeric keypad on mobile without rejecting "3.75". */
  mode?: "text" | "decimal" | "numeric" | "email" | "tel";
  maxLength?: number;
  autoFocus?: boolean;
  multiline?: boolean;
  rows?: number;
  /**
   * Credential input: masks the value and opts out of autofill, autocorrect and
   * spellcheck.
   *
   * Masking is the least of it. `spellCheck` on a text input sends its contents
   * to the browser's spelling service on some platforms, and an API token is
   * not a word — a credential field that is merely `type="text"` can leak the
   * secret off the machine before it is ever submitted. `autoComplete="off"`
   * plus `data-1p-ignore` also stops password managers from offering to save a
   * Shopify token as the user's login for this site.
   */
  secret?: boolean;
}

export function TextField({
  value,
  onChange,
  placeholder,
  disabled,
  mode = "text",
  maxLength,
  autoFocus,
  multiline,
  rows = 3,
  secret,
  ...shell
}: TextFieldProps) {
  const flagged = shell.invalid ?? Boolean(shell.error);
  const common = {
    value,
    placeholder,
    disabled,
    maxLength,
    // `data-autofocus` rather than the DOM attribute: the Modal focuses it
    // AFTER its open animation, so the browser cannot scroll the page to an
    // element that is still transitioning in.
    ...(autoFocus ? { "data-autofocus": true } : {}),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(e.target.value),
    "aria-invalid": flagged ? true : undefined,
  };
  return (
    <FieldShell {...shell}>
      {multiline ? (
        <textarea
          {...common}
          rows={rows}
          className={controlClass(flagged, "h-auto resize-y py-2")}
        />
      ) : (
        <input
          {...common}
          type={secret ? "password" : undefined}
          {...(secret
            ? {
                autoComplete: "off",
                autoCorrect: "off",
                spellCheck: false,
                "data-1p-ignore": true,
                "data-lpignore": true,
              }
            : {})}
          inputMode={mode === "text" ? undefined : mode}
          className={controlClass(flagged)}
        />
      )}
    </FieldShell>
  );
}

export interface NumberFieldProps extends Omit<FieldShellProps, "children"> {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
}

export function NumberField({
  value,
  onChange,
  min,
  max,
  disabled,
  ...shell
}: NumberFieldProps) {
  return (
    <FieldShell {...shell}>
      <input
        type="number"
        className={controlClass(shell.invalid ?? Boolean(shell.error))}
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        disabled={disabled}
        // Empty input parses to NaN, which would reach the API as null and fail
        // an @IsInt() validator with a message about the wrong thing.
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        aria-invalid={shell.invalid ?? Boolean(shell.error) ? true : undefined}
      />
    </FieldShell>
  );
}

export interface DateTimeFieldProps extends Omit<FieldShellProps, "children"> {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  /** `datetime-local` (default) or a plain calendar date. */
  granularity?: "datetime" | "date";
}

/**
 * A date/time input that looks like every other field.
 *
 * It exists because the Banners dialog hand-rolled two `datetime-local` inputs
 * with a copy of the field chrome pasted inline — which is how they missed the
 * disabled state, the invalid outline, and the focus anchor the form needs to
 * scroll to them.
 *
 * The value stays in the browser's LOCAL wire format (`YYYY-MM-DDTHH:mm`), not
 * an ISO instant: the control refuses to display anything else, and converting
 * to UTC belongs at the submit boundary where the timezone intent is known.
 */
export function DateTimeField({
  value,
  onChange,
  disabled,
  granularity = "datetime",
  ...shell
}: DateTimeFieldProps) {
  const flagged = shell.invalid ?? Boolean(shell.error);
  return (
    <FieldShell {...shell}>
      <input
        type={granularity === "date" ? "date" : "datetime-local"}
        className={controlClass(flagged)}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={flagged ? true : undefined}
      />
    </FieldShell>
  );
}

export interface SelectFieldProps extends Omit<FieldShellProps, "children"> {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  disabled?: boolean;
  placeholder?: string;
}

export function SelectField({
  value,
  onChange,
  options,
  disabled,
  placeholder,
  ...shell
}: SelectFieldProps) {
  return (
    <FieldShell {...shell}>
      <select
        className={controlClass(shell.invalid ?? Boolean(shell.error))}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={shell.invalid ?? Boolean(shell.error) ? true : undefined}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

/**
 * The SAME props as `SelectField`, backed by the themed react-select in
 * `components/ui/Select` so the list is searchable.
 *
 * Project rule: every select the user meets is type-to-filter. This adapter
 * exists so call sites keep passing `value: string` / `onChange(string)` and
 * a flat `options` array instead of hand-rolling react-select's option-object
 * contract at each one.
 */
export function SearchSelectField({
  value,
  onChange,
  options,
  disabled,
  placeholder,
  onSearch,
  searching,
  selectedLabel,
  ...shell
}: SelectFieldProps & {
  /**
   * Server-side typeahead. Called with the typed text once the user has
   * paused for 200ms; the parent swaps `options` for the matches. Local
   * filtering is switched off — the server already filtered.
   */
  onSearch?: (q: string) => void;
  searching?: boolean;
  /** Label of the current value, kept by the parent: a search can replace
   *  `options` and drop the picked row. */
  selectedLabel?: string;
}) {
  const selected =
    options.find((o) => o.value === value) ??
    (value && selectedLabel ? { value, label: selectedLabel } : null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <FieldShell {...shell}>
      <Select
        value={selected}
        options={options}
        {...(onSearch
          ? {
              isLoading: searching,
              filterOption: null,
              onInputChange: (q: string, meta: { action: string }) => {
                if (meta.action !== "input-change") return;
                if (timer.current) clearTimeout(timer.current);
                timer.current = setTimeout(() => onSearch(q), 200);
              },
            }
          : {})}
        isDisabled={disabled}
        placeholder={placeholder ?? "Select…"}
        invalid={shell.invalid ?? Boolean(shell.error)}
        onChange={(opt: SelectOption | null) => onChange(opt?.value ?? "")}
      />
    </FieldShell>
  );
}

export interface SwitchFieldProps {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
  disabled?: boolean;
  wide?: boolean;
}

export function SwitchField({
  label,
  value,
  onChange,
  hint,
  disabled,
  wide,
}: SwitchFieldProps) {
  return (
    <label
      className={`flex items-start gap-2.5 ${wide ? "sm:col-span-2" : ""} ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <input
        type="checkbox"
        checked={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
      />
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-[var(--text-strong)]">{label}</span>
        {hint && (
          <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>
        )}
      </span>
    </label>
  );
}

/**
 * A value in ar / en / ru, as one control group.
 *
 * Every translatable column in this schema is a NOT NULL triple
 * (`name_ar`/`name_en`/`name_ru`). Three loose TextFields per concept means
 * three chances to forget one and get a driver error instead of a message, so
 * the triple is the unit the form works in.
 */
export interface LocalizedFieldProps {
  label: string;
  /** Rendered right after the label (e.g. a status icon). */
  labelAddon?: React.ReactNode;
  value: { ar: string; en: string; ru: string };
  onChange: (v: { ar: string; en: string; ru: string }) => void;
  errors?: { ar?: string | null; en?: string | null; ru?: string | null };
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
  autoFocus?: boolean;
  /**
   * Locales the form does NOT require, and what they fall back to.
   *
   * A localized field marked `required` used to mean "all three, no
   * exceptions", which is how an optional translation ended up rejected with a
   * bare "Required" on a tab the user never opened. Naming the optional
   * locales here lets the label say so on the tab itself, instead of leaving it
   * to be discovered at save time.
   */
  optionalLocales?: FieldLocale[];
  /** Shown as the placeholder of an empty optional locale: what will be stored. */
  fallbackFrom?: FieldLocale;
  /**
   * Schema keys this one control stands in for, keyed by locale — e.g.
   * `{ en: "nameEn", ar: "nameAr", ru: "nameRu" }`.
   *
   * Declared so `useEntityForm` can scroll to this field when the failure is on
   * a locale that is not the visible tab. Without it a validation error on the
   * Russian name is a red dot on a tab nobody scrolled to.
   */
  names?: Record<FieldLocale, string>;
}

export type FieldLocale = "en" | "ar" | "ru";

const LOCALES: Array<{ key: FieldLocale; label: string }> = [
  { key: "en", label: "EN" },
  { key: "ar", label: "AR" },
  { key: "ru", label: "RU" },
];

/**
 * The EN / AR / RU switcher, as one exported control.
 *
 * ONE definition because it appears on plain localized fields AND on the
 * rich-text editor, and two copies is how the two drift. Sized as real
 * buttons (h-9 / px-4 / text-sm / bold) — the previous 11px pills were not
 * legible to the operations staff who use this form all day. The dot still
 * carries filled / error state so a missing locale is visible without
 * opening each tab.
 */
export function LocaleTabs({
  value,
  onChange,
  filled,
  errored,
}: {
  value: FieldLocale;
  onChange: (l: FieldLocale) => void;
  filled: (l: FieldLocale) => boolean;
  errored: (l: FieldLocale) => boolean;
}) {
  return (
    <div className="flex gap-2" role="tablist">
      {LOCALES.map((l) => {
        const on = value === l.key;
        return (
          <button
            key={l.key}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${l.label} locale`}
            onClick={() => onChange(l.key)}
            className={`flex h-9 items-center gap-2 rounded-[var(--radius-md)] border px-4 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] ${
              on
                ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)] hover:text-[var(--text-strong)]"
            }`}
          >
            {l.label}
            <span
              aria-hidden
              className={`h-2 w-2 rounded-full ${
                errored(l.key)
                  ? "bg-danger"
                  : filled(l.key)
                    ? "bg-success"
                    : on
                      ? "bg-white/50"
                      : "bg-[var(--border-strong)]"
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

export function LocalizedField({
  label,
  labelAddon,
  value,
  onChange,
  errors,
  required,
  multiline,
  maxLength,
  autoFocus,
  optionalLocales,
  fallbackFrom = "en",
  names,
}: LocalizedFieldProps) {
  const [tab, setTab] = React.useState<FieldLocale>("en");

  /**
   * Jump to the first failing locale when the form flags this field.
   *
   * The red dot on a tab says WHICH locale is wrong, but only once you look at
   * the tabs. Since the form has just scrolled here and raised a toast naming
   * this exact locale, the tab it names should already be the one open —
   * otherwise the user is told "Name (Russian) is required" while staring at a
   * filled English box.
   */
  const errorKey = LOCALES.map((l) => (errors?.[l.key] ? l.key : "")).join("");
  React.useEffect(() => {
    const failing = LOCALES.find((l) => errors?.[l.key]);
    if (failing) setTab(failing.key);
    // Keyed on WHICH locales are failing, not the error objects themselves —
    // a parent re-render that rebuilds an equivalent `errors` literal must not
    // yank the tab back while the user is typing in another one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorKey]);

  const tabOptional = optionalLocales?.includes(tab) ?? false;
  // An empty optional locale is not empty in the database — it stores the
  // fallback. Showing that value as the placeholder says exactly what will be
  // saved, so nobody has to guess whether blank means blank.
  const placeholder = tabOptional ? value[fallbackFrom] : undefined;

  // Tabs rather than three stacked inputs: three locales × six fields is
  // eighteen controls in one dialog, which is a scroll container nobody
  // finishes. The dot marks which locales are already filled so a missing one
  // is visible WITHOUT opening each tab.
  const flagged = Boolean(errors?.[tab]);

  return (
    <div
      className="flex flex-col gap-1.5 sm:col-span-2"
      data-field-group={names ? Object.values(names).join(" ") : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`text-xs font-semibold uppercase tracking-wide ${
            errors?.en || errors?.ar || errors?.ru
              ? "text-danger"
              : "text-[var(--text-body)]"
          }`}
        >
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
          {labelAddon && <span className="ms-1 inline-flex align-middle normal-case">{labelAddon}</span>}
          {tabOptional && (
            <span className="ms-2 font-normal normal-case text-[var(--text-muted)]">
              optional — leave empty to use {fallbackFrom.toUpperCase()}
            </span>
          )}
        </span>
        <LocaleTabs
          value={tab}
          onChange={setTab}
          // An optional locale counts as filled once its fallback is: nothing
          // is missing there, so a warning dot would be a false alarm.
          filled={(l) =>
            (value[l].trim() ||
              (optionalLocales?.includes(l) ? value[fallbackFrom].trim() : "")
            ).length > 0
          }
          errored={(l) => Boolean(errors?.[l])}
        />
      </div>

      {multiline ? (
        <textarea
          data-autofocus={autoFocus && tab === "en" ? true : undefined}
          rows={3}
          dir={tab === "ar" ? "rtl" : "ltr"}
          placeholder={placeholder}
          maxLength={maxLength}
          aria-invalid={flagged ? true : undefined}
          className={controlClass(flagged, "h-auto resize-y py-2")}
          value={value[tab]}
          onChange={(e) => onChange({ ...value, [tab]: e.target.value })}
        />
      ) : (
        <input
          data-autofocus={autoFocus && tab === "en" ? true : undefined}
          // Arabic must render right-to-left while being typed, or the author
          // cannot tell correct text from mangled text.
          dir={tab === "ar" ? "rtl" : "ltr"}
          placeholder={placeholder}
          maxLength={maxLength}
          aria-invalid={flagged ? true : undefined}
          className={controlClass(flagged)}
          value={value[tab]}
          onChange={(e) => onChange({ ...value, [tab]: e.target.value })}
        />
      )}
      {errors?.[tab] && (
        <span role="alert" className="sr-only">
          {errors[tab]}
        </span>
      )}
    </div>
  );
}
