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

export interface FieldShellProps {
  label: string;
  /** Field-level message. Rendered under the control, never as an alert. */
  error?: string | null;
  hint?: string;
  required?: boolean;
  /** Span both columns of the two-column grid. */
  wide?: boolean;
  children: React.ReactNode;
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
  wide,
  children,
  htmlFor,
  group,
}: FieldShellProps) {
  const className = `flex flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`;
  const caption = (
    <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
      {label}
      {required && <span className="ml-0.5 text-danger">*</span>}
    </span>
  );
  const body = (
    <>
      {caption}
      {children}
      {hint && !error && (
        <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>
      )}
      {error && (
        <span role="alert" className="text-[11px] font-medium text-danger">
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
      <div role="group" aria-label={label} className={className}>
        {body}
      </div>
    );
  }

  return (
    <label htmlFor={htmlFor} className={className}>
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
  ...shell
}: TextFieldProps) {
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
    "aria-invalid": shell.error ? true : undefined,
  };
  return (
    <FieldShell {...shell}>
      {multiline ? (
        <textarea
          {...common}
          rows={rows}
          className={`${fieldClass} h-auto resize-y py-2`}
        />
      ) : (
        <input
          {...common}
          inputMode={mode === "text" ? undefined : mode}
          className={fieldClass}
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
        className={fieldClass}
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        disabled={disabled}
        // Empty input parses to NaN, which would reach the API as null and fail
        // an @IsInt() validator with a message about the wrong thing.
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        aria-invalid={shell.error ? true : undefined}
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
        className={fieldClass}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={shell.error ? true : undefined}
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
  ...shell
}: SelectFieldProps) {
  const selected = options.find((o) => o.value === value) ?? null;
  return (
    <FieldShell {...shell}>
      <Select
        value={selected}
        options={options}
        isDisabled={disabled}
        placeholder={placeholder ?? "Select…"}
        aria-invalid={shell.error ? true : undefined}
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
  value,
  onChange,
  errors,
  required,
  multiline,
  maxLength,
  autoFocus,
  optionalLocales,
  fallbackFrom = "en",
}: LocalizedFieldProps) {
  const [tab, setTab] = React.useState<FieldLocale>("en");
  const tabOptional = optionalLocales?.includes(tab) ?? false;
  // An empty optional locale is not empty in the database — it stores the
  // fallback. Showing that value as the placeholder says exactly what will be
  // saved, so nobody has to guess whether blank means blank.
  const placeholder = tabOptional ? value[fallbackFrom] : undefined;

  // Tabs rather than three stacked inputs: three locales × six fields is
  // eighteen controls in one dialog, which is a scroll container nobody
  // finishes. The dot marks which locales are already filled so a missing one
  // is visible WITHOUT opening each tab.
  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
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
          className={`${fieldClass} h-auto resize-y py-2`}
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
          className={fieldClass}
          value={value[tab]}
          onChange={(e) => onChange({ ...value, [tab]: e.target.value })}
        />
      )}
      {errors?.[tab] && (
        <span role="alert" className="text-[11px] font-medium text-danger">
          {errors[tab]}
        </span>
      )}
    </div>
  );
}
