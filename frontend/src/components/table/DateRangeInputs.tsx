"use client";

import * as React from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import type { Translate } from "@/lib/i18n";

/**
 * The custom From / To pair. Date-only by default; the clock checkbox adds
 * times. The toggle column is exactly as tall as the inputs (h-10), so it
 * never grows the row.
 */
export function DateRangeInputs({
  from,
  to,
  onFrom,
  onTo,
  t,
}: {
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  t: Translate;
}) {
  // A value that already carries a time (re-opened filter, shared URL) turns it on.
  const [checked, setChecked] = React.useState(false);
  const withTime = checked || from.length > 10 || to.length > 10;
  const mode = withTime ? "datetime" : "date";

  const toggle = (on: boolean): void => {
    setChecked(on);
    const convert = (v: string, time: string): string =>
      !v ? "" : on ? `${v.slice(0, 10)} ${time}` : v.slice(0, 10);
    onFrom(convert(from, "00:00"));
    onTo(convert(to, "23:59"));
  };

  return (
    <div className="mt-2 flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <DatePicker
          key={mode}
          mode={mode}
          value={from}
          onChange={(v) => onFrom(v ?? "")}
          max={to || undefined}
          defaultHour={0}
          defaultMinute={0}
          placeholder={t("table.dateFrom")}
          aria-label={t("table.dateFrom")}
        />
      </div>
      <div className="min-w-0 flex-1">
        <DatePicker
          key={mode}
          mode={mode}
          value={to}
          onChange={(v) => onTo(v ?? "")}
          min={from || undefined}
          defaultHour={23}
          defaultMinute={59}
          placeholder={t("table.dateTo")}
          aria-label={t("table.dateTo")}
        />
      </div>
      <label
        className="flex h-10 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 text-[var(--text-body)]"
        title={t("table.withTime")}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        <input
          type="checkbox"
          checked={withTime}
          onChange={(e) => toggle(e.target.checked)}
          aria-label={t("table.withTime")}
          className="m-0 h-3.5 w-3.5 accent-[var(--color-primary)]"
        />
      </label>
    </div>
  );
}
