"use client";

import * as React from "react";
import { GlassDropdown } from "@/components/shell/GlassDropdown";
import { cn } from "@/lib/cn";

export interface PickerOption {
  value: string;
  label: string;
  /** Right-aligned muted text — a code, a team, a count. */
  hint?: string;
  /** Leading mark: a flag, an avatar, a colour dot. */
  icon?: React.ReactNode;
  /** Extra text matched by the search box but not displayed. */
  keywords?: string;
}

interface Props {
  options: PickerOption[];
  value: string[];
  onChange: (values: string[]) => void;
  /** Shown on the trigger when nothing is selected — and it means "all". */
  allLabel: string;
  /** Plural noun for the "3 agents" trigger label. */
  noun: string;
  icon?: React.ReactNode;
  /** Hide the search box for short lists. */
  searchable?: boolean;
  /** Trigger content rendered after the label (e.g. a stack of flags). */
  adornment?: (selected: string[]) => React.ReactNode;
  /** Per-row rendering; defaults to icon + label + hint. */
  renderOption?: (option: PickerOption, checked: boolean) => React.ReactNode;
  className?: string;
}

/**
 * The multi-select used by every "which of these" filter on the report pages.
 *
 * AN EMPTY SELECTION MEANS ALL, and the trigger says so in words. That is the
 * single most important behaviour here: a filter that renders as "0 selected"
 * over a full table teaches people the table is broken, and one that renders
 * blank leaves them unable to tell a filtered report from an unfiltered one.
 *
 * The panel is `cs-pop-solid` (opaque) rather than the app's glass: it opens
 * from inside the sticky filter bar, which has its own `backdrop-filter`, and a
 * nested backdrop filter samples an empty backdrop — the glass version renders
 * as a see-through sheet with the page legible straight through the options.
 */
export function MultiPicker({
  options,
  value,
  onChange,
  allLabel,
  noun,
  icon,
  searchable = true,
  adornment,
  renderOption,
  className,
}: Props) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      `${o.label} ${o.hint ?? ""} ${o.keywords ?? ""}`.toLowerCase().includes(q),
    );
  }, [options, query]);

  const toggle = (v: string): void => {
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  };

  const label =
    value.length === 0
      ? allLabel
      : value.length === 1
        ? (options.find((o) => o.value === value[0])?.label ?? value[0])
        : `${value.length} ${noun}`;

  return (
    <GlassDropdown
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      align="start"
      panelClassName="cs-pop-solid w-[268px] p-2"
      trigger={({ toggle: t }) => (
        <button
          type="button"
          onClick={t}
          className={cn(
            "inline-flex h-9 max-w-[220px] items-center gap-2 rounded-[var(--radius-md)] border px-2.5 text-[12.5px] font-semibold transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
            value.length > 0
              ? "border-primary-400 bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-200"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]",
            className,
          )}
        >
          {icon}
          <span className="truncate">{label}</span>
          {value.length > 1 && adornment?.(value)}
          <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden className="shrink-0 opacity-60">
            <path
              d="M2 4.5 6 8.5 10 4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
    >
      {searchable && (
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${noun}`}
          aria-label={`Search ${noun}`}
          className="mb-1.5 h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
        />
      )}

      <div className="mb-1 flex items-center justify-between px-1 pb-1">
        <button
          type="button"
          onClick={() => onChange([])}
          disabled={value.length === 0}
          className="text-[11.5px] font-semibold text-primary-600 hover:underline disabled:opacity-40 disabled:no-underline dark:text-primary-300"
        >
          {allLabel}
        </button>
        <button
          type="button"
          onClick={() => onChange(options.map((o) => o.value))}
          className="text-[11.5px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          Select every
        </button>
      </div>

      <ul className="cs-scroll-thin max-h-[264px] overflow-y-auto">
        {filtered.map((o) => {
          const checked = value.includes(o.value);
          return (
            <li key={o.value}>
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-[12.5px] transition-colors",
                  checked ? "bg-primary-50 dark:bg-primary-500/12" : "hover:bg-[var(--surface-muted)]",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(o.value)}
                  className="h-3.5 w-3.5 shrink-0"
                />
                {renderOption ? (
                  renderOption(o, checked)
                ) : (
                  <>
                    {o.icon}
                    <span className="min-w-0 flex-1 truncate font-medium text-[var(--text)]">
                      {o.label}
                    </span>
                    {o.hint && (
                      <span className="shrink-0 text-[10.5px] text-[var(--text-muted)]">{o.hint}</span>
                    )}
                  </>
                )}
              </label>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="px-2 py-3 text-center text-[12px] text-[var(--text-muted)]">
            Nothing matches “{query}”.
          </li>
        )}
      </ul>
    </GlassDropdown>
  );
}
