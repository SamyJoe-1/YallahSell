"use client";

import type { MessageKey, Translate } from "@/lib/i18n";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { XIcon } from "./icons";
import { DATE_PRESETS, type DatePreset, type FilterDef, type TableState } from "./types";

/**
 * The filter popover.
 *
 * ONE panel handles every field type a list page can need — search box,
 * searchable select, multiselect, yes/no, and the date control with presets and
 * a custom range. A page declares `FilterDef[]`; it never renders an input.
 *
 * Ten filters is an expected number here, not an edge case, so the panel
 * scrolls internally and the footer (Clear / Apply) stays pinned. A dialog
 * whose primary button scrolls out of reach is one people learn to distrust.
 */

interface Props {
  open: boolean;
  onClose: () => void;
  filters: FilterDef[];
  state: TableState;
  onApply: (
    values: Record<string, string | string[] | undefined>,
    date: { preset: DatePreset; from?: string; to?: string },
  ) => void;
  onClear: () => void;
  showDate: boolean;
  t: Translate;
}

export function FilterPanel({
  open,
  onClose,
  filters,
  state,
  onApply,
  onClear,
  showDate,
  t,
}: Props) {
  // Draft state: edits are local until Apply. Filtering live on every keystroke
  // would fire a query per character and make "set five filters then look" —
  // the actual task — impossible to do without four wasted round trips.
  const [draft, setDraft] = React.useState(state.values);
  const [preset, setPreset] = React.useState<DatePreset>(state.datePreset);
  const [from, setFrom] = React.useState(state.dateFrom ?? "");
  const [to, setTo] = React.useState(state.dateTo ?? "");
  const [optionQuery, setOptionQuery] = React.useState<Record<string, string>>({});

  // Re-seed whenever the panel opens, so a cancelled edit is genuinely
  // discarded rather than lingering until remount.
  React.useEffect(() => {
    if (open) {
      setDraft(state.values);
      setPreset(state.datePreset);
      setFrom(state.dateFrom ?? "");
      setTo(state.dateTo ?? "");
      setOptionQuery({});
    }
  }, [open, state]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const set = (k: string, v: string | string[] | undefined): void =>
    setDraft((d) => ({ ...d, [k]: v }));

  const toggleMulti = (k: string, v: string): void => {
    const cur = (draft[k] as string[] | undefined) ?? [];
    set(k, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
  };

  const field =
    "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm " +
    "focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]";

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px] cs-tbl-scrim"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("table.filters")}
        className={cn(
          "fixed inset-x-3 top-16 z-50 mx-auto flex max-h-[80vh] w-auto max-w-2xl flex-col overflow-hidden",
          "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-2xl",
          "cs-tbl-panel",
        )}
      >
        <header className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <h2 className="text-sm font-semibold">{t("table.filters")}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-body)] hover:bg-[var(--surface-muted)]"
            aria-label={t("common.close")}
          >
            ✕
          </button>
        </header>

        <div className="grid gap-4 overflow-y-auto p-5 sm:grid-cols-2">
          {showDate && (
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                {t("table.dateRange")}
              </label>
              <Select
                value={{ value: preset, label: t(`table.date.${preset}` as MessageKey) }}
                onChange={(o) => o && setPreset(o.value as DatePreset)}
                options={DATE_PRESETS.map((p) => ({
                  value: p,
                  label: t(`table.date.${p}` as MessageKey),
                }))}
                isSearchable
                aria-label={t("table.dateRange")}
              />
              {/* Custom reveals two datetime inputs. Picking just a date
                  (leaving the time untouched) defaults "from" to the start of
                  that day and "to" to the end of it, so a bare date still
                  behaves like a whole-day range — but either side accepts an
                  explicit time when the user needs finer precision. */}
              {preset === "custom" && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <DatePicker
                    mode="datetime"
                    value={from}
                    onChange={(v) => setFrom(v ?? "")}
                    max={to || undefined}
                    defaultHour={0}
                    defaultMinute={0}
                    placeholder={t("table.dateFrom")}
                    aria-label={t("table.dateFrom")}
                  />
                  <DatePicker
                    mode="datetime"
                    value={to}
                    onChange={(v) => setTo(v ?? "")}
                    min={from || undefined}
                    defaultHour={23}
                    defaultMinute={59}
                    placeholder={t("table.dateTo")}
                    aria-label={t("table.dateTo")}
                  />
                </div>
              )}
            </div>
          )}

          {filters.map((f) => {
            const q = (optionQuery[f.key] ?? "").toLowerCase();
            const opts = (f.options ?? []).filter(
              (o) => !q || o.label.toLowerCase().includes(q),
            );
            return (
              <div
                key={f.key}
                className={f.kind === "multiselect" ? "sm:col-span-2" : undefined}
              >
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                  {f.label}
                </label>

                {f.kind === "search" && (
                  <input
                    type="search"
                    className={field}
                    placeholder={f.placeholder}
                    value={(draft[f.key] as string) ?? ""}
                    onChange={(e) => set(f.key, e.target.value)}
                  />
                )}

                {f.kind === "bool" && (
                  <Select
                    value={
                      draft[f.key] === undefined
                        ? null
                        : {
                            value: draft[f.key] as string,
                            label:
                              draft[f.key] === "true" ? t("common.yes") : t("common.no"),
                          }
                    }
                    onChange={(o) => set(f.key, o?.value || undefined)}
                    options={[
                      { value: "true", label: t("common.yes") },
                      { value: "false", label: t("common.no") },
                    ]}
                    placeholder={t("table.any")}
                    isClearable
                    isSearchable
                  />
                )}

                {f.kind === "select" && (
                  // react-select is searchable by design (type to filter) —
                  // no separate search box needed above it, unlike the
                  // pill-based multiselect below.
                  <Select
                    value={
                      draft[f.key]
                        ? ((f.options ?? []).find((o) => o.value === draft[f.key]) ?? {
                            value: draft[f.key] as string,
                            label: draft[f.key] as string,
                          })
                        : null
                    }
                    onChange={(o) => set(f.key, o?.value || undefined)}
                    options={f.options ?? []}
                    placeholder={t("table.any")}
                    isClearable
                    isSearchable={f.searchable !== false}
                    noOptionsMessage={() => t("table.noOptions")}
                  />
                )}

                {f.kind === "multiselect" && (
                  <>
                    {f.searchable && (f.options?.length ?? 0) > 8 && (
                      <input
                        type="search"
                        className={cn(field, "mb-2 h-9")}
                        placeholder={t("table.searchOptions")}
                        value={optionQuery[f.key] ?? ""}
                        onChange={(e) =>
                          setOptionQuery((s) => ({ ...s, [f.key]: e.target.value }))
                        }
                      />
                    )}
                    <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] p-2">
                      {opts.map((o) => {
                        const on =
                          ((draft[f.key] as string[] | undefined) ?? []).includes(
                            o.value,
                          );
                        return (
                          <button
                            key={o.value}
                            type="button"
                            onClick={() => toggleMulti(f.key, o.value)}
                            aria-pressed={on}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                              on
                                ? "border-primary-500 bg-primary-600 text-white"
                                : "border-[var(--border)] hover:bg-[var(--surface-muted)]",
                            )}
                          >
                            {o.icon}
                            {o.label}
                          </button>
                        );
                      })}
                      {opts.length === 0 && (
                        <span className="px-1 text-xs text-[var(--text-body)]/70">
                          {t("table.noOptions")}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3">
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              onClear();
              onClose();
            }}
          >
            <XIcon />
            {t("table.clearAll")}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                onApply(draft, { preset, from: from || undefined, to: to || undefined });
                onClose();
              }}
            >
              {t("table.apply")}
            </Button>
          </div>
        </footer>
      </div>
    </>
  );
}
