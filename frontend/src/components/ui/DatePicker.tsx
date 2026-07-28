"use client";

import * as React from "react";
import flatpickr from "flatpickr";
import { Arabic } from "flatpickr/dist/l10n/ar.js";
import type { Instance } from "flatpickr/dist/types/instance";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import "flatpickr/dist/flatpickr.min.css";
import "./date-picker.css";

export interface DatePickerProps {
  value?: string;
  /** Fires with `Y-m-d` (or `Y-m-d H:i` when `time`) — the same shape the API expects. */
  onChange: (value: string | undefined) => void;
  mode?: "date" | "datetime";
  min?: string;
  max?: string;
  placeholder?: string;
  /** Hour/minute flatpickr fills in when a date is picked but time is left untouched (datetime mode only). */
  defaultHour?: number;
  defaultMinute?: number;
  "aria-label"?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
}

/**
 * Every date/datetime field in the app goes through flatpickr — never the bare
 * `<input type="date">`. The native control's affordance, format and keyboard
 * behaviour differ per browser/OS, which is unacceptable on pages people use
 * daily. flatpickr is themed to the design tokens below and follows the
 * current locale (including Arabic month names + RTL layout).
 */
export function DatePicker({
  value,
  onChange,
  mode = "date",
  min,
  max,
  placeholder,
  defaultHour,
  defaultMinute,
  disabled,
  className,
  id,
  ...aria
}: DatePickerProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const fpRef = React.useRef<Instance | null>(null);
  const { locale, dir } = useI18n();
  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const dateFormat = mode === "datetime" ? "Y-m-d H:i" : "Y-m-d";
  const altFormat = mode === "datetime" ? "M j, Y — h:i K" : "M j, Y";

  const altInputClass = cn(
    "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]",
    "placeholder:text-[var(--text-muted)] focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]",
    "disabled:cursor-not-allowed disabled:opacity-60",
    className,
  );

  // Rebuild the instance when the shape of the picker changes; date value,
  // min/max are pushed onto the live instance instead (see effects below) so
  // typing/navigating the calendar isn't interrupted by a remount.
  React.useEffect(() => {
    if (!inputRef.current) return;
    const fp = flatpickr(inputRef.current, {
      dateFormat,
      altInput: true,
      altFormat,
      altInputClass,
      enableTime: mode === "datetime",
      time_24hr: false,
      defaultHour: defaultHour ?? 0,
      defaultMinute: defaultMinute ?? 0,
      allowInput: true,
      locale: locale === "ar" ? Arabic : undefined,
      disableMobile: true,
      onChange: (_dates, dateStr) => {
        onChangeRef.current(dateStr || undefined);
      },
    });
    fpRef.current = Array.isArray(fp) ? fp[0] : fp;
    return () => {
      fpRef.current?.destroy();
      fpRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, locale]);

  React.useEffect(() => {
    const fp = fpRef.current;
    if (!fp) return;
    if (value) fp.setDate(value, false);
    else fp.clear();
  }, [value]);

  React.useEffect(() => {
    fpRef.current?.set("minDate", min || null);
  }, [min]);

  React.useEffect(() => {
    fpRef.current?.set("maxDate", max || null);
  }, [max]);

  // The visible field is flatpickr's own altInput; copy over the bits React
  // props control that flatpickr doesn't take as init config.
  const ariaLabel = aria["aria-label"];
  React.useEffect(() => {
    const alt = fpRef.current?.altInput;
    if (!alt) return;
    // Imperative DOM sync onto flatpickr's own alt-input element — outside
    // React's tree entirely, so the compiler's ref-mutation check doesn't
    // apply here.
    // eslint-disable-next-line react-hooks/immutability
    if (placeholder !== undefined) alt.placeholder = placeholder;
    alt.dir = dir;
    alt.disabled = !!disabled;
    if (ariaLabel) alt.setAttribute("aria-label", ariaLabel);
    // Re-applied whenever the instance itself is rebuilt too, so a fresh
    // altInput (new mode/locale) picks these back up.
  }, [placeholder, dir, disabled, ariaLabel, mode, locale]);

  // flatpickr is supposed to flip this input to `type="hidden"` once altInput
  // takes over, but that's an imperative `setAttribute` racing against
  // whatever triggered this render — observed unreliable in practice, leaving
  // a bare unstyled box sitting next to the themed altInput. `hidden` (our
  // own class, applied unconditionally) removes it from layout regardless of
  // flatpickr's internal timing. The wrapper div keeps both this input and
  // the altInput flatpickr injects as its sibling inside one grid cell.
  return (
    <div className="contents">
      <input ref={inputRef} id={id} defaultValue={value} readOnly className="hidden" />
    </div>
  );
}
