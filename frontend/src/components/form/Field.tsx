"use client";

import * as React from "react";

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
}: FieldShellProps) {
  return (
    <label
      htmlFor={htmlFor}
      className={`flex flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`}
    >
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
      </span>
      {children}
      {hint && !error && (
        <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>
      )}
      {error && (
        <span role="alert" className="text-[11px] font-medium text-danger">
          {error}
        </span>
      )}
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
}

const LOCALES = [
  { key: "en" as const, label: "EN" },
  { key: "ar" as const, label: "AR" },
  { key: "ru" as const, label: "RU" },
];

export function LocalizedField({
  label,
  value,
  onChange,
  errors,
  required,
  multiline,
  maxLength,
  autoFocus,
}: LocalizedFieldProps) {
  const [tab, setTab] = React.useState<"en" | "ar" | "ru">("en");

  // Tabs rather than three stacked inputs: three locales × six fields is
  // eighteen controls in one dialog, which is a scroll container nobody
  // finishes. The dot marks which locales are already filled so a missing one
  // is visible WITHOUT opening each tab.
  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
        </span>
        <div className="flex gap-1" role="tablist">
          {LOCALES.map((l) => {
            const filled = value[l.key].trim().length > 0;
            const bad = Boolean(errors?.[l.key]);
            return (
              <button
                key={l.key}
                type="button"
                role="tab"
                aria-selected={tab === l.key}
                onClick={() => setTab(l.key)}
                className={`flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-semibold transition ${
                  tab === l.key
                    ? "bg-[var(--color-primary)] text-white"
                    : "bg-[var(--surface-2)] text-[var(--text-body)] hover:text-[var(--text-strong)]"
                }`}
              >
                {l.label}
                <span
                  aria-hidden
                  className={`h-1.5 w-1.5 rounded-full ${
                    bad
                      ? "bg-danger"
                      : filled
                        ? "bg-success"
                        : "bg-[var(--border)]"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {multiline ? (
        <textarea
          data-autofocus={autoFocus && tab === "en" ? true : undefined}
          rows={3}
          dir={tab === "ar" ? "rtl" : "ltr"}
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
