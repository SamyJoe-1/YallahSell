"use client";

import * as React from "react";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select, type SelectOption } from "@/components/ui/Select";
import { Alert } from "@/components/ui/Alert";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { InlineError } from "@/components/feedback/Fallbacks";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { cn } from "@/lib/cn";
import {
  clearLogs,
  fetchAllLogEntries,
  fetchLogDays,
  fetchLogEntries,
  fetchLogHours,
  fetchLogSections,
  fetchLogStats,
  type AppLogEntry,
  type LogLevel,
  type LogSectionInfo,
  type LogStatRow,
  type LogStats,
} from "@/lib/api/logs";

/**
 * Application logs — the operator's window into the classified pipeline.
 *
 * WHAT THIS PAGE IS FOR, IN ORDER
 * 1. "Is anything wrong right now?"  → the stat cards (failure RATE, not raw
 *    counts: 40 errors out of 4 requests and out of 400,000 are opposite
 *    situations and a count cannot tell them apart).
 * 2. "Where is it wrong?"            → the section chips and the top-failing
 *    operation/route tables.
 * 3. "What exactly happened?"        → the filtered entry list, and the
 *    traceId search that takes a reference a user quoted from an error screen
 *    straight to the line that produced it.
 *
 * Everything here is a COLD path — a handful of admins, a few times an hour.
 * Whole-file scans on the server are fine and deliberate (see app-log.ts);
 * the only load-bearing performance decision on this page is not to poll.
 */

const PAGE_SIZE = 100;

const LEVELS: Array<{ value: LogLevel; label: string; tone: string }> = [
  { value: "error", label: "Errors", tone: "var(--color-danger)" },
  { value: "warn", label: "Warnings", tone: "var(--color-warning)" },
  { value: "info", label: "Info", tone: "var(--color-info)" },
];

function fmtBytes(bytes: number): string {
  if (bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** Failure rate → colour. Thresholds are judgement calls, stated once here. */
function rateTone(rate: number): string {
  if (rate >= 5) return "var(--color-danger)";
  if (rate >= 1) return "var(--color-warning)";
  return "var(--color-success)";
}

const levelTone: Record<LogLevel, string> = {
  error: "var(--color-danger)",
  warn: "var(--color-warning)",
  info: "var(--color-info)",
};

export default function LogsPage() {
  const user = useDashboardUser();
  const canView = user?.permissions.includes("logs.view") ?? false;
  const canManage = user?.permissions.includes("logs.manage") ?? false;

  const [sections, setSections] = React.useState<LogSectionInfo[]>([]);
  const [days, setDays] = React.useState<string[]>([]);
  const [day, setDay] = React.useState("");
  const [hours, setHours] = React.useState<string[]>([]);
  const [hour, setHour] = React.useState("");
  const [section, setSection] = React.useState<string>(""); // "" = all
  const [levels, setLevels] = React.useState<LogLevel[]>([]);
  const [search, setSearch] = React.useState("");
  const [traceId, setTraceId] = React.useState("");

  const [stats, setStats] = React.useState<LogStats | null>(null);
  const [entries, setEntries] = React.useState<AppLogEntry[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());

  // Submit-only fields (search/traceId) are mirrored so the auto-load effect
  // reads their latest value without re-firing on every keystroke.
  const submitRef = React.useRef({ search, traceId });
  React.useEffect(() => {
    submitRef.current = { search, traceId };
  }, [search, traceId]);

  /* ── bootstrap ─────────────────────────────────────────────────────── */

  React.useEffect(() => {
    if (!canView) {
      setLoading(false);
      return;
    }
    let ignore = false;
    Promise.all([fetchLogSections(), fetchLogDays()])
      .then(([s, d]) => {
        if (ignore) return;
        setSections(s);
        setDays(d);
        setDay((prev) => prev || d[0] || todayKey());
      })
      .catch((e: unknown) => {
        if (!ignore) setError(friendlyMessage(e).message);
      });
    return () => {
      ignore = true;
    };
  }, [canView]);

  React.useEffect(() => {
    if (!canView || !day) return;
    fetchLogHours(day, section || undefined)
      .then(setHours)
      .catch(() => setHours([]));
  }, [canView, day, section]);

  /* ── data ──────────────────────────────────────────────────────────── */

  const load = React.useCallback(
    (offset: number, append: boolean) => {
      if (!day) return;
      setLoading(true);
      const { search: s, traceId: tid } = submitRef.current;
      fetchLogEntries({
        day,
        hour: hour === "" ? undefined : Number(hour),
        sections: section ? [section] : undefined,
        levels: levels.length ? levels : undefined,
        search: s.trim() || undefined,
        traceId: tid.trim() || undefined,
        offset,
        limit: PAGE_SIZE,
      })
        .then((res) => {
          setError(null);
          setTotal(res.total);
          setEntries((prev) => (append ? [...prev, ...res.entries] : res.entries));
        })
        .catch((e: unknown) => setError(friendlyMessage(e).message))
        .finally(() => setLoading(false));
    },
    [day, hour, section, levels],
  );

  React.useEffect(() => {
    load(0, false);
  }, [load]);

  const loadStats = React.useCallback(() => {
    if (!day) return;
    fetchLogStats(day)
      .then(setStats)
      // Stats failing must not blank the entries below — they are independent
      // questions and one being unanswerable does not make the other useless.
      .catch(() => setStats(null));
  }, [day]);

  React.useEffect(loadStats, [loadStats]);

  /* ── actions ───────────────────────────────────────────────────────── */

  const doExport = async () => {
    setExporting(true);
    try {
      const { search: s, traceId: tid } = submitRef.current;
      const { entries, total, truncated } = await fetchAllLogEntries({
        day,
        hour: hour === "" ? undefined : Number(hour),
        sections: section ? [section] : undefined,
        levels: levels.length ? levels : undefined,
        search: s.trim() || undefined,
        traceId: tid.trim() || undefined,
      });

      // Grouped by calendar date, newest date first — the shape asked for.
      const byDate: Record<string, AppLogEntry[]> = {};
      for (const e of entries) {
        const key = e.t.slice(0, 10);
        (byDate[key] ??= []).push(e);
      }
      const ordered = Object.fromEntries(
        Object.entries(byDate).sort(([a], [b]) => (a < b ? 1 : -1)),
      );

      const payload = {
        exportedAt: new Date().toISOString(),
        filter: {
          day,
          hour: hour === "" ? null : Number(hour),
          section: section || null,
          levels: levels.length ? levels : null,
          search: s.trim() || null,
          traceId: tid.trim() || null,
        },
        count: entries.length,
        total,
        truncated,
        byDate: ordered,
      };

      const name = `logs_${day}${section ? `_${section}` : ""}${
        hour === "" ? "" : `_${hour}h`
      }.json`;
      downloadJson(payload, name);
      notify.success(
        truncated
          ? `Exported ${entries.length} of ${total} entries (capped)`
          : `Exported ${entries.length} entr${entries.length === 1 ? "y" : "ies"}`,
      );
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setExporting(false);
    }
  };

  const doClear = async (scope: "section" | "day" | "all") => {
    const label =
      scope === "section"
        ? `all “${sectionLabel(sections, section)}” logs for ${day}`
        : scope === "day"
          ? `every log from ${day}`
          : "EVERY log file, for every section and every day";
    const ok = await popup.confirm({
      title: "Delete logs?",
      message: `This permanently deletes ${label}. Logs are the evidence of what went wrong — once deleted they cannot be recovered.`,
      confirmText: "Delete",
      type: "error",
    });
    if (!ok) return;

    setBusy(true);
    try {
      await clearLogs({
        section: scope === "section" ? section : undefined,
        day: scope === "all" ? undefined : day,
        resetStats: scope !== "section",
      });
      notify.success("Logs cleared");
      const [s, d] = await Promise.all([fetchLogSections(), fetchLogDays()]);
      setSections(s);
      setDays(d);
      if (scope === "all") setDay(d[0] ?? todayKey());
      load(0, false);
      loadStats();
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleLevel = (level: LogLevel) =>
    setLevels((prev) =>
      prev.includes(level) ? prev.filter((l) => l !== level) : [...prev, level],
    );

  const toggleExpanded = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  /* ── render ────────────────────────────────────────────────────────── */

  const dayOptions: SelectOption[] = (days.length ? days : [todayKey()]).map(
    (d) => ({ value: d, label: d }),
  );
  const hourOptions: SelectOption[] = [
    { value: "", label: "All hours" },
    ...hours.map((h) => ({ value: h, label: `${h}:00 – ${h}:59` })),
  ];

  if (!canView) {
    return (
      <div className="mx-auto max-w-5xl">
        <Alert tone="error">
          You need the <code>logs.view</code> permission to view application logs.
        </Alert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* ── Header ─────────────────────────────────────────────────── */}
      <Card>
        <CardBody className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <CardTitle>Application logs</CardTitle>
              <CardDescription>
                Every error, warning and notable event, classified by domain.
                Anything we couldn’t attribute lands in <b>General</b> — look
                there first when something seems missing. Paste a reference id
                from an error screen into “Trace id” to jump straight to it.
              </CardDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Select
                options={dayOptions}
                value={dayOptions.find((o) => o.value === day) ?? dayOptions[0]}
                onChange={(o) => setDay(o?.value ?? "")}
                className="w-40"
              />
              <Button
                size="sm"
                className="whitespace-nowrap"
                loading={exporting}
                disabled={exporting || loading}
                onClick={() => void doExport()}
                title={
                  section
                    ? `Export the “${sectionLabel(sections, section)}” logs for ${day} as JSON`
                    : `Export every log from ${day} as JSON`
                }
              >
                Export JSON
              </Button>
              {canManage && (
                <Button
                  variant="danger"
                  size="sm"
                  className="whitespace-nowrap"
                  loading={busy}
                  disabled={busy}
                  onClick={() => void doClear(section ? "section" : "day")}
                  title={
                    section
                      ? `Delete the “${sectionLabel(sections, section)}” logs for ${day}`
                      : `Delete every log from ${day}`
                  }
                >
                  Clear
                </Button>
              )}
            </div>
          </div>

          {error && (
            <InlineError message={error} onRetry={() => load(0, false)} />
          )}

          <StatCards stats={stats} />
        </CardBody>
      </Card>

      {/* ── Sections ───────────────────────────────────────────────── */}
      <Card>
        <CardBody className="space-y-3">
          <p className="text-[12px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
            Sections
          </p>
          <div className="flex flex-wrap gap-2">
            <SectionChip
              label="All sections"
              active={section === ""}
              onClick={() => setSection("")}
            />
            {sections.map((s) => {
              // Badge = lines you can actually OPEN in this section today
              // (errors + warnings on disk), NOT the failure-rate counter —
              // that counts access-denied/expired-token rejections a section
              // never writes a line for, which is why chips used to show a
              // count with an empty list underneath.
              const c = stats?.sectionCounts.find((r) => r.section === s.id);
              const onDisk = c ? c.errors + c.warnings : 0;
              return (
                <SectionChip
                  key={s.id}
                  label={s.label}
                  active={section === s.id}
                  title={`${s.description}\n${fmtBytes(s.bytes)} · ${s.files} file(s)`}
                  badge={onDisk > 0 ? String(onDisk) : undefined}
                  muted={s.files === 0}
                  onClick={() => setSection(s.id)}
                />
              );
            })}
          </div>
          {section && (
            <p className="text-[12.5px] text-[var(--text-muted)]">
              {sections.find((s) => s.id === section)?.description}
            </p>
          )}
        </CardBody>
      </Card>

      {/* ── Filters ────────────────────────────────────────────────── */}
      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {LEVELS.map((l) => {
              const active = levels.includes(l.value);
              return (
                <button
                  key={l.value}
                  type="button"
                  onClick={() => toggleLevel(l.value)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-bold transition-all",
                    active
                      ? "text-white"
                      : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-heading)]",
                  )}
                  style={
                    active
                      ? { background: l.tone, borderColor: l.tone }
                      : undefined
                  }
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ background: active ? "#fff" : l.tone }}
                  />
                  {l.label}
                </button>
              );
            })}
            <span className="text-[12px] text-[var(--text-faint)]">
              {levels.length === 0 && "showing all levels"}
            </span>
          </div>

          <form
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              load(0, false);
            }}
          >
            <Select
              label="Hour"
              options={hourOptions}
              value={hourOptions.find((o) => o.value === hour) ?? hourOptions[0]}
              onChange={(o) => setHour(o?.value ?? "")}
            />
            <Input
              label="Search"
              placeholder="message, code, operation…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Input
              label="Trace id"
              placeholder="paste a reference"
              value={traceId}
              onChange={(e) => setTraceId(e.target.value)}
            />
            <div className="flex items-end">
              <Button type="submit" size="sm" loading={loading}>
                Apply filters
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      {/* ── Worst offenders ────────────────────────────────────────── */}
      {stats?.available && (stats.operations.length > 0 || stats.routes.length > 0) && (
        <div className="grid gap-5 lg:grid-cols-2">
          <RateTable
            title="Failing operations"
            caption="API calls ranked by failures today, with the share of their own traffic that failed."
            rows={stats.operations}
          />
          <RateTable
            title="Failing pages"
            caption="Routes ranked the same way. Dynamic ids are collapsed to :id."
            rows={stats.routes}
          />
        </div>
      )}

      {/* ── Entries ────────────────────────────────────────────────── */}
      <Card>
        <CardBody className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
              Entries
            </p>
            <p className="font-mono text-[11.5px] text-[var(--text-faint)]">
              {entries.length} / {total}
            </p>
          </div>

          {!loading && entries.length === 0 && (
            <p className="py-12 text-center text-[13px] font-medium text-[var(--text-muted)]">
              Nothing logged for this filter. That is the good outcome.
            </p>
          )}

          <div className="space-y-1.5">
            {entries.map((e, i) => {
              const key = `${e.t}-${i}`;
              const open = expanded.has(key);
              return (
                <article
                  key={key}
                  className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)]/60"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpanded(key)}
                    className="flex w-full items-start gap-3 p-3 text-start transition-colors hover:bg-[var(--surface-sunken)]/60"
                  >
                    <span
                      className="mt-1 h-2 w-2 shrink-0 rounded-full"
                      style={{ background: levelTone[e.level] }}
                      title={e.level}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <code
                          className="rounded px-1.5 py-0.5 font-mono text-[11px] font-bold"
                          style={{
                            background: `color-mix(in srgb, ${levelTone[e.level]} 14%, transparent)`,
                            color: levelTone[e.level],
                          }}
                        >
                          {e.code}
                        </code>
                        <span className="rounded-full bg-[var(--surface-sunken)] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
                          {e.section}
                        </span>
                        {e.origin === "client" && (
                          <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--brand)]">
                            browser
                          </span>
                        )}
                        <span className="ms-auto shrink-0 font-mono text-[10.5px] text-[var(--text-faint)]">
                          {fmtTime(e.t)}
                        </span>
                      </span>
                      <span className="mt-1 block break-words text-[13px] font-semibold text-[var(--text-heading)]">
                        {e.message}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10.5px] text-[var(--text-faint)]">
                        {[e.op, e.route, e.traceId && `trace ${e.traceId}`]
                          .filter(Boolean)
                          .join("  ·  ") || "—"}
                      </span>
                    </span>
                  </button>

                  {open && (
                    <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--surface-sunken)]/50 p-3">
                      <DetailGrid entry={e} />
                      {e.contextJson && (
                        <Pre title="Context" body={pretty(e.contextJson)} />
                      )}
                      {e.stack?.length ? (
                        <Pre title="Stack" body={e.stack.join("\n")} />
                      ) : null}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {entries.length < total && (
            <div className="pt-1 text-center">
              <Button
                variant="ghost"
                size="sm"
                loading={loading}
                onClick={() => load(entries.length, true)}
              >
                Load more
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      {canManage && (
        <div className="pb-2 text-center">
          <button
            type="button"
            onClick={() => void doClear("all")}
            disabled={busy}
            className="text-[12px] font-bold text-[var(--color-danger)] underline-offset-2 hover:underline disabled:opacity-50"
          >
            Delete every log file (all sections, all days)
          </button>
        </div>
      )}
    </div>
  );
}

/* ── pieces ───────────────────────────────────────────────────────────── */

/**
 * Hand a JSON blob to the browser as a download. The object URL is revoked on
 * the next tick, not synchronously — revoking in the same frame races the
 * click-driven navigation and some browsers save a zero-byte file.
 */
function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function todayKey(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function sectionLabel(sections: LogSectionInfo[], id: string): string {
  return sections.find((s) => s.id === id)?.label ?? id;
}

function pretty(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}

function StatCards({ stats }: { stats: LogStats | null }) {
  if (!stats) {
    return (
      <InlineError
        compact
        message="Failure-rate stats are unavailable right now — the entries below are still accurate."
      />
    );
  }

  const requests = stats.total.ok + stats.total.err;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat
        label="Failure rate"
        value={stats.available ? `${stats.total.errorRate}%` : "—"}
        tone={stats.available ? rateTone(stats.total.errorRate) : undefined}
        hint={
          stats.available
            ? `${stats.total.err.toLocaleString()} of ${requests.toLocaleString()} requests`
            : "counter store unavailable"
        }
      />
      <Stat
        label="Requests"
        value={stats.available ? requests.toLocaleString() : "—"}
        hint="today"
      />
      <Stat
        label="Errors"
        value={stats.errors.toLocaleString()}
        tone="var(--color-danger)"
        hint="on disk"
      />
      <Stat
        label="Warnings"
        value={stats.warnings.toLocaleString()}
        tone="var(--color-warning)"
        hint="on disk"
      />
      <Stat
        label="Events"
        value={stats.infos.toLocaleString()}
        tone="var(--color-info)"
        hint="info level"
      />
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)]/60 p-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
        {label}
      </p>
      <p
        className="mt-1 font-display text-[22px] font-[800] leading-none"
        style={{ color: tone ?? "var(--text-heading)" }}
      >
        {value}
      </p>
      {hint && (
        <p className="mt-1 text-[11px] text-[var(--text-muted)]">{hint}</p>
      )}
    </div>
  );
}

function SectionChip({
  label,
  active,
  onClick,
  badge,
  title,
  muted,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  badge?: string;
  title?: string;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-all",
        active
          ? "border-transparent text-white shadow-[var(--shadow-brand)]"
          : muted
            ? "border-[var(--border-subtle)] text-[var(--text-faint)] hover:text-[var(--text-muted)]"
            : "border-[var(--border)] text-[var(--text-body)] hover:text-[var(--brand)]",
      )}
      style={active ? { background: "var(--brand-grad)" } : undefined}
    >
      {label}
      {badge && (
        <span
          className="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none"
          style={{
            background: active
              ? "rgba(255,255,255,0.25)"
              : "color-mix(in srgb, var(--color-danger) 16%, transparent)",
            color: active ? "#fff" : "var(--color-danger)",
          }}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

function RateTable({
  title,
  caption,
  rows,
}: {
  title: string;
  caption: string;
  rows: LogStatRow[];
}) {
  const shown = rows.filter((r) => r.err > 0).slice(0, 8);
  return (
    <Card>
      <CardBody className="space-y-3">
        <div>
          <p className="text-[13.5px] font-bold text-[var(--text-heading)]">
            {title}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">{caption}</p>
        </div>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-[12.5px] text-[var(--text-muted)]">
            No failures recorded today.
          </p>
        ) : (
          <div className="space-y-1.5">
            {shown.map((r) => (
              <div key={r.key} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-[var(--text-body)]">
                  {r.key}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--text-faint)]">
                  {r.err}/{r.ok + r.err}
                </span>
                <span
                  className="w-14 shrink-0 text-end font-mono text-[11.5px] font-bold"
                  style={{ color: rateTone(r.errorRate) }}
                >
                  {r.errorRate}%
                </span>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function DetailGrid({ entry }: { entry: AppLogEntry }) {
  const rows: Array<[string, string | null | undefined]> = [
    ["Time", new Date(entry.t).toLocaleString()],
    ["Level", entry.level],
    ["Section", entry.section],
    ["Origin", entry.origin],
    ["Operation", entry.op],
    ["Route", entry.route],
    ["User", entry.userId],
    ["Trace id", entry.traceId],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <dt className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
              {k}
            </dt>
            <dd className="break-all font-mono text-[11.5px] text-[var(--text-body)]">
              {v}
            </dd>
          </div>
        ))}
    </dl>
  );
}

function Pre({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
        {title}
      </p>
      <pre className="cs-scroll-thin max-h-64 overflow-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-body)]">
        {body}
      </pre>
    </div>
  );
}
