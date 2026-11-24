"use client";

import type { MessageKey, Translate } from "@/lib/i18n";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import {
  startExport,
  pollExportJob,
  startOrdersExport,
  pollOrdersExportJob,
  type ExportJob,
} from "@/lib/api/exports";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { authStore } from "@/lib/auth-store";
import { downloadUrl } from "@/lib/api-url";
import { DATE_PRESETS, type DatePreset, type TableState } from "./types";

/**
 * Export dialog: confirm the window, then watch a REAL progress bar.
 *
 * The bar is driven by `rowsDone / rowsTotal` reported by the server, not by a
 * CSS animation. That distinction matters at 10k+ rows: a fake bar that reaches
 * the end while the job is still running teaches people the export is broken,
 * and they retry — which doubles the load on the exact operation that was
 * already slow.
 */

/** One selectable sheet column. `key` is the server's column key. */
export interface ExportColumnOption {
  key: string;
  label: string;
}

/**
 * Remembered per browser. We store the columns the operator switched OFF, not
 * the ones left on — so a column the server adds next month defaults to
 * exported instead of silently missing from every sheet forever.
 */
const columnsStorageKey = (kind: string): string => `cs.export.hiddenCols.${kind}`;

function readHidden(kind: string): string[] {
  try {
    const raw = window.localStorage.getItem(columnsStorageKey(kind));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeHidden(kind: string, hidden: string[]): void {
  try {
    if (hidden.length) window.localStorage.setItem(columnsStorageKey(kind), JSON.stringify(hidden));
    else window.localStorage.removeItem(columnsStorageKey(kind));
  } catch {
    /* private mode / quota — the choice just won't persist */
  }
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** Export kind — selects the fetcher AND the column set, server-side. */
  kind: string;
  state: TableState;
  showDate: boolean;
  /**
   * Sections whose export takes filters the shared `AdminExportArgs` cannot
   * carry (currently only Orders) supply this. It turns the CURRENT table
   * state + anything the page folds in itself (sidebar view → pinned statuses)
   * into the argument object for that section's own start-export mutation. Its
   * presence is what routes this dialog to `startOrdersExport` instead of the
   * generic `adminStartExport`.
   */
  buildArgs?: (state: TableState) => Record<string, unknown>;
  /**
   * With `buildArgs`: the section's OWN start/poll pair, in place of the Orders one.
   * (Clients ride this: same job engine, its own mutation and its own grant.)
   */
  exportApi?: {
    start: (args: Record<string, unknown>) => Promise<ExportJob>;
    poll: (id: string) => Promise<ExportJob>;
  };
  /**
   * Row count for the CURRENT filtered view — passed down from the list
   * query the table already ran (`page.pageInfo.total`), never fetched here.
   * A dedicated "how many would this export" call would be a second query
   * that exists only to answer a question the first one already answered.
   */
  total?: number;
  /**
   * Row ids the user has ticked on the table. Non-empty ⇒ the export is exactly
   * those rows; empty ⇒ the whole filtered view. Cleared by the table on any
   * filter / page change, same as the checkboxes themselves.
   */
  selectedIds?: string[];
  /** When given, a collapsed "Customize Columns" section is offered. */
  columnOptions?: ExportColumnOption[];
  t: Translate;
}

/**
 * Poll cadence. Fast enough that the bar moves, slow enough that a 10-minute
 * export is 300 requests rather than 6,000.
 */
const POLL_MS = 1200;
/** Give up after 15 minutes rather than polling a dead job forever. */
const MAX_POLLS = (15 * 60 * 1000) / POLL_MS;

/**
 * The export window opens at THIS MONTH, never at the list's "all time" default:
 * an unbounded export of a hot table is the request most likely to time out, to
 * hit the 100k row cap, or to hand someone a sheet far larger than they meant to
 * ask for. If the operator has already narrowed the list's own date filter, that
 * (narrower) choice is respected instead. A selected-rows export ignores the
 * window entirely — see `run` — so the control is hidden in that case.
 */
function seedPreset(state: TableState): DatePreset {
  return state.datePreset === "all" ? "this_month" : state.datePreset;
}

export function ExportDialog({ open, onClose, kind, state, showDate, total, selectedIds, t, buildArgs, exportApi, columnOptions }: Props) {
  // Non-empty ⇒ the sheet is exactly the ticked rows; the date window does not
  // apply and its control is not shown.
  const hasSelection = Boolean(selectedIds && selectedIds.length);

  const [preset, setPreset] = React.useState<DatePreset>(() => seedPreset(state));
  const [from, setFrom] = React.useState(state.dateFrom ?? "");
  const [to, setTo] = React.useState(state.dateTo ?? "");
  const [job, setJob] = React.useState<ExportJob | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [colsOpen, setColsOpen] = React.useState(false);
  const [hidden, setHidden] = React.useState<string[]>([]);

  const toggleColumn = (key: string): void =>
    setHidden((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      writeHidden(kind, next);
      return next;
    });
  const setAllColumns = (on: boolean): void => {
    const next = on ? [] : (columnOptions ?? []).map((c) => c.key);
    writeHidden(kind, next);
    setHidden(next);
  };

  /**
   * Every failure here is announced as a toast, like every other failed action
   * in the app — this dialog used to draw its own red block.
   *
   * `fail` keeps that in ONE place because there are four ways an export can
   * die (start refused, poll timeout, server-reported failure, download 401)
   * and they were four different shapes of the same message.
   */
  const fail = React.useCallback((message: string): void => {
    notify.error(message, { title: t("table.export") });
    setBusy(false);
  }, [t]);

  // One live timer, cleared on unmount and on close. A poll that outlives the
  // dialog writes into an unmounted component and keeps hitting the API for a
  // result nobody is waiting for.
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  React.useEffect(() => stop, [stop]);

  React.useEffect(() => {
    if (open) {
      setPreset(seedPreset(state));
      setFrom(state.dateFrom ?? "");
      setTo(state.dateTo ?? "");
      setJob(null);
      setBusy(false);
      setColsOpen(false);
      setHidden(readHidden(kind));
    } else {
      stop();
    }
  }, [open, state, stop, kind]);

  if (!open) return null;

  const allKeys = (columnOptions ?? []).map((c) => c.key);
  const visibleKeys = allKeys.filter((k) => !hidden.includes(k));
  const noColumns = allKeys.length > 0 && visibleKeys.length === 0;

  const run = async (): Promise<void> => {
    if (noColumns) {
      notify.error(t("export.atLeastOneColumn"), { title: t("table.export") });
      return;
    }
    setBusy(true);
    try {
      // A selected-rows export is "exactly these rows". Sending any window with
      // it would let the server drop a ticked row that falls outside the range —
      // so the request goes up explicitly unbounded (the backend also ignores
      // the window when `ids` is present; this keeps the job's label honest).
      const dateArgs = hasSelection
        ? { datePreset: "all" as DatePreset, dateFrom: undefined, dateTo: undefined }
        : {
            datePreset: preset,
            dateFrom:
              preset === "custom" || preset === "custom_date"
                ? from || undefined
                : undefined,
            dateTo:
              preset === "custom" || preset === "custom_date"
                ? to || undefined
                : undefined,
          };
      const ids = selectedIds && selectedIds.length ? selectedIds : undefined;
      const started = buildArgs
        ? await (exportApi?.start ?? startOrdersExport)({
            perPage: state.perPage,
            ...buildArgs(state),
            ...dateArgs,
            ids,
            // Omitted when nothing is switched off ⇒ server exports everything.
            columns:
              allKeys.length && visibleKeys.length < allKeys.length ? visibleKeys : undefined,
          })
        : await startExport(kind, { ...state, ...dateArgs }, ids);
      setJob(started);

      let polls = 0;
      let failedPolls = 0;
      const tick = async (): Promise<void> => {
        polls += 1;
        if (polls > MAX_POLLS) {
          fail(t("export.timeout"));
          return;
        }
        try {
          const next = await (buildArgs ? (exportApi?.poll ?? pollOrdersExportJob) : pollExportJob)(
            started.id,
          );
          failedPolls = 0;
          setJob(next);
          if (next.status === "ready") {
            setBusy(false);
            return;
          }
          if (next.status === "failed") {
            fail(next.error ?? t("export.failed"));
            return;
          }
          timer.current = setTimeout(() => void tick(), POLL_MS);
        } catch (e) {
          // A single dropped poll is a network blip, not a failed export — keep
          // polling. But a poll that keeps failing (job lost, backend or Redis
          // down) must END the dialog with the reason; retrying forever is what
          // showed "0 of … rows" with no way out.
          failedPolls += 1;
          if (failedPolls >= 3) {
            fail(friendlyMessage(e).message);
            return;
          }
          timer.current = setTimeout(() => void tick(), POLL_MS * 2);
        }
      };
      timer.current = setTimeout(() => void tick(), POLL_MS);
    } catch (e) {
      fail(friendlyMessage(e).message);
    }
  };

  /**
   * The download is an authenticated GET, so it cannot be a plain <a href>: the
   * browser would send it without the bearer token and get a 401. Fetch it with
   * the token, then hand the blob to a synthetic link.
   */
  const download = async (): Promise<void> => {
    if (!job?.downloadUrl) return;
    try {
      const res = await fetch(downloadUrl(job.downloadUrl), {
        headers: { Authorization: `Bearer ${authStore.access ?? ""}` },
      });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = job.filename ?? "export.xlsx";
      a.click();
      URL.revokeObjectURL(url);
      onClose();
    } catch {
      fail(t("export.downloadFailed"));
    }
  };

  const pct = job?.percent ?? 0;
  const running = job !== null && (job.status === "queued" || job.status === "running");

  return (
    <>
      <div
        className="fixed inset-0 z-[90] bg-black/30 backdrop-blur-[2px] cs-tbl-scrim"
        onClick={running ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("table.export")}
        // Stay beside the desktop sidebar (--cs-shell-inset), never under it.
        style={{ insetInlineStart: "max(0.75rem, var(--cs-shell-inset, 0px))" }}
        className={cn(
          "fixed inset-x-3 top-24 z-[91] mx-auto w-auto max-w-md overflow-hidden",
          "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-2xl",
          "cs-tbl-panel",
        )}
      >
        <header className="border-b border-[var(--border)] px-5 py-3">
          <h2 className="text-sm font-semibold">{t("table.export")}</h2>
        </header>

        <div className="space-y-4 p-5">
          {!job && (
            <>
              {showDate && !hasSelection && (
                <div>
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
                  {preset === "custom_date" && (
                    <div className="mt-2">
                      <DatePicker
                        mode="date"
                        value={from}
                        onChange={(v) => {
                          setFrom(v ?? "");
                          setTo(v ?? "");
                        }}
                        placeholder={t("table.exactDate")}
                        aria-label={t("table.exactDate")}
                      />
                    </div>
                  )}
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
                  {/* The resolved dates, always spelled out. "This month" is
                      not the same month for everyone reading the sheet later,
                      and a report with an ambiguous window is a report nobody
                      can reconcile. */}
                  <p className="mt-2 text-xs text-[var(--text-body)]/80">
                    {describePreset(preset, from, to, t)}
                  </p>
                </div>
              )}
              {/* Only shown while the export window still matches the list's
                  current one — the count came from that load, not a fresh
                  query, so it stops being true the moment the date range in
                  this dialog is changed. */}
              {hasSelection ? (
                <p className="text-xs font-medium text-[var(--text-body)]">
                  {t("export.selectedCount", { n: selectedIds!.length })}
                </p>
              ) : (
                total !== undefined &&
                preset === state.datePreset && (
                  <p className="text-xs text-[var(--text-body)]">
                    {t("export.matchingCount", { n: total })}
                  </p>
                )
              )}
              {columnOptions && columnOptions.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setColsOpen((v) => !v)}
                    aria-expanded={colsOpen}
                    className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--text-body)] hover:bg-[var(--surface-muted)]"
                  >
                    <span>{t("export.customizeColumns")}</span>
                    <span className="flex items-center gap-2 font-normal text-[var(--text-body)]/70">
                      {t("export.columnsCount", { n: visibleKeys.length, total: allKeys.length })}
                      <span aria-hidden="true" className={cn("transition-transform", colsOpen && "rotate-180")}>
                        ▾
                      </span>
                    </span>
                  </button>
                  {colsOpen && (
                    <div className="mt-2">
                      <div className="mb-2 flex gap-3 text-xs">
                        <button type="button" className="font-semibold text-primary-600 hover:underline" onClick={() => setAllColumns(true)}>
                          {t("export.selectAll")}
                        </button>
                        <button type="button" className="font-semibold text-primary-600 hover:underline" onClick={() => setAllColumns(false)}>
                          {t("export.clearAll")}
                        </button>
                      </div>
                      <div className="grid max-h-64 grid-cols-3 gap-x-3 gap-y-1.5 overflow-y-auto">
                        {columnOptions.map((c) => (
                          <label key={c.key} className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-body)]">
                            <input
                              type="checkbox"
                              className="h-3.5 w-3.5 shrink-0"
                              checked={!hidden.includes(c.key)}
                              onChange={() => toggleColumn(c.key)}
                            />
                            <span className="truncate" title={c.label}>{c.label}</span>
                          </label>
                        ))}
                      </div>
                      {noColumns && (
                        <p className="mt-2 text-xs text-red-600">{t("export.atLeastOneColumn")}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {job && (
            <div className="space-y-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full rounded-full bg-primary-600 transition-[width] duration-300 ease-out"
                  style={{ width: `${pct}%` }}
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                />
              </div>
              <p className="text-xs text-[var(--text-body)]">
                {job.status === "ready"
                  ? t("export.ready", { n: job.rowsDone })
                  : t("export.progress", {
                      done: job.rowsDone,
                      total: job.rowsTotal || "…",
                      pct,
                    })}
              </p>
              {job.windowLabel && (
                <p className="text-xs text-[var(--text-body)]/70">{job.windowLabel}</p>
              )}
            </div>
          )}

        </div>

        <footer className="flex justify-end gap-2 border-t border-[var(--border)] px-5 py-3">
          <Button variant="outline" size="sm" onClick={onClose} disabled={running}>
            {job?.status === "ready" ? t("common.close") : t("common.cancel")}
          </Button>
          {job?.status === "ready" ? (
            <Button size="sm" onClick={() => void download()}>
              {t("export.download")}
            </Button>
          ) : (
            <Button size="sm" onClick={() => void run()} disabled={busy}>
              {busy ? t("export.working") : t("table.export")}
            </Button>
          )}
        </footer>
      </div>
    </>
  );
}

/** Mirror of the server's window resolution, for the "means" line only. */
function describePreset(
  preset: DatePreset,
  from: string,
  to: string,
  t: Translate,
): string {
  const d = new Date();
  const iso = (x: Date): string => x.toISOString().slice(0, 10);
  const startOfDay = (x: Date): Date =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate());
  switch (preset) {
    case "all":
      return t("table.date.all");
    case "today":
      return iso(startOfDay(d));
    case "yesterday": {
      const y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
      return iso(y);
    }
    case "this_week": {
      const dow = (d.getDay() + 6) % 7;
      const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
      return `${iso(s)} → ${iso(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6))}`;
    }
    case "this_month":
      return `${iso(new Date(d.getFullYear(), d.getMonth(), 1))} → ${iso(
        new Date(d.getFullYear(), d.getMonth() + 1, 0),
      )}`;
    case "this_year":
      return `${d.getFullYear()}-01-01 → ${d.getFullYear()}-12-31`;
    case "custom_date":
      return from || t(`table.date.${preset}` as MessageKey);
    case "custom":
      return from || to
        ? `${from || "…"} → ${to || "…"}`
        : t(`table.date.${preset}` as MessageKey);
  }
}
