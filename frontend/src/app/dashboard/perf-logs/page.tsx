"use client";

import * as React from "react";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select, type SelectOption } from "@/components/ui/Select";
import { Alert } from "@/components/ui/Alert";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  fetchPerfLogDays,
  fetchPerfLogHours,
  fetchPerfLogEntries,
  clearPerfLogs,
  type PerfLogEntry,
} from "@/lib/api/perf";
import { cn } from "@/lib/cn";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";

const PAGE_SIZE = 200;

/** Entries grouped by navigation — "user opened page X, then all this ran". */
interface NavGroup {
  key: string;
  pageview?: PerfLogEntry;
  operations: PerfLogEntry[];
  newestT: string;
}

function groupByNavigation(entries: PerfLogEntry[]): NavGroup[] {
  const groups = new Map<string, NavGroup>();
  let anon = 0;
  for (const e of entries) {
    // Entries without a navId (older clients, direct API hits) stand alone.
    const key = e.navId ?? `anon-${anon++}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, operations: [], newestT: e.t };
      groups.set(key, g);
    }
    if (e.type === "pageview") g.pageview = e;
    else g.operations.push(e);
    if (e.t > g.newestT) g.newestT = e.t;
  }
  return [...groups.values()].sort((a, b) => (a.newestT < b.newestT ? 1 : -1));
}

function fmtMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** Color a duration: fast → muted, slow → warning, very slow → danger. */
function msTone(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "text-[var(--text-muted)]";
  if (ms >= 1000) return "text-danger font-semibold";
  if (ms >= 300) return "text-warning font-semibold";
  return "text-[var(--text-muted)]";
}

const badge =
  "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold";

export default function PerfLogsPage() {
  // Auth guard + me() live in the shell (dashboard/layout.tsx).
  const user = useDashboardUser();

  const [days, setDays] = React.useState<string[]>([]);
  const [day, setDay] = React.useState<string>("");
  const [hours, setHours] = React.useState<string[]>([]);
  const [hour, setHour] = React.useState<string>(""); // "" = all hours
  const [type, setType] = React.useState<string>(""); // "" = all types
  const [route, setRoute] = React.useState("");
  const [minMs, setMinMs] = React.useState("");

  const [entries, setEntries] = React.useState<PerfLogEntry[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [clearing, setClearing] = React.useState(false);
  /**
   * LOAD failures only. The CLEAR action toasts (below), like every other
   * mutation — the page is still on screen and does not need a banner to
   * explain a button the user just pressed.
   */
  const [error, setError] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());

  const canView = user?.permissions.includes("logs.view") ?? false;

  // ---- data loading ----
  React.useEffect(() => {
    if (!canView) return;
    fetchPerfLogDays()
      .then((d) => {
        setDays(d);
        setDay((prev) => prev || d[0] || "");
      })
      .catch((e) => setError(friendlyMessage(e).message));
  }, [canView]);

  React.useEffect(() => {
    if (!canView || !day) return;
    fetchPerfLogHours(day)
      .then(setHours)
      .catch(() => setHours([]));
  }, [canView, day]);

  // route/minMs only apply on submit — mirrored into a ref so the auto-load
  // effect can read their latest values without re-firing on every keystroke.
  const submitFieldsRef = React.useRef({ route, minMs });
  React.useEffect(() => {
    submitFieldsRef.current = { route, minMs };
  }, [route, minMs]);

  const buildFilter = (offset: number) => {
    const { route: r, minMs: m } = submitFieldsRef.current;
    return {
      day,
      hour: hour === "" ? undefined : Number(hour),
      type: type === "" ? undefined : (type as "operation" | "pageview"),
      route: r.trim() || undefined,
      minMs: m.trim() ? Number(m) : undefined,
      offset,
      limit: PAGE_SIZE,
    };
  };

  const applyResult = React.useCallback(
    (res: { entries: PerfLogEntry[]; total: number }, append: boolean) => {
      setError(null);
      setTotal(res.total);
      setEntries((prev) => (append ? [...prev, ...res.entries] : res.entries));
    },
    [],
  );

  // Auto-load when day/hour/type change. State updates only inside async
  // continuations; the ignore flag drops stale responses when filters change
  // faster than the network answers.
  React.useEffect(() => {
    if (!canView || !day) return;
    let ignore = false;
    const { route: r, minMs: m } = submitFieldsRef.current;
    fetchPerfLogEntries({
      day,
      hour: hour === "" ? undefined : Number(hour),
      type: type === "" ? undefined : (type as "operation" | "pageview"),
      route: r.trim() || undefined,
      minMs: m.trim() ? Number(m) : undefined,
      offset: 0,
      limit: PAGE_SIZE,
    })
      .then((res) => {
        if (!ignore) applyResult(res, false);
      })
      .catch((e: unknown) => {
        if (!ignore) setError(friendlyMessage(e).message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [canView, day, hour, type, applyResult]);

  /** Event-handler entry point (Filter button, Load more). */
  const reload = (offset: number, append: boolean) => {
    setLoading(true);
    fetchPerfLogEntries(buildFilter(offset))
      .then((res) => applyResult(res, append))
      .catch((e: unknown) =>
        setError(friendlyMessage(e).message),
      )
      .finally(() => setLoading(false));
  };

  /** Wipe every log on the server, then reset the view to its empty state. */
  const clearAll = async () => {
    if (
      !window.confirm(
        "Delete ALL performance logs? This wipes every recorded page view and API operation and cannot be undone.",
      )
    )
      return;
    setClearing(true);
    try {
      await clearPerfLogs();
      setEntries([]);
      setTotal(0);
      setHours([]);
      setHour("");
      const d = await fetchPerfLogDays();
      setDays(d);
      setDay(d[0] ?? "");
      setError(null);
      notify.success("Performance logs cleared");
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, {
        title: "Could not clear the logs",
        reference: reference ?? undefined,
      });
    } finally {
      setClearing(false);
    }
  };

  const groups = React.useMemo(() => groupByNavigation(entries), [entries]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });


  const dayOptions: SelectOption[] = days.map((d) => ({ value: d, label: d }));
  const hourOptions: SelectOption[] = [
    { value: "", label: "All hours" },
    ...hours.map((h) => ({ value: h, label: `${h}:00 – ${h}:59` })),
  ];
  const typeOptions: SelectOption[] = [
    { value: "", label: "All records" },
    { value: "pageview", label: "Page views" },
    { value: "operation", label: "API operations" },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
        <Card>
          <CardBody className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <CardTitle>Performance logs</CardTitle>
                <CardDescription>
                  Every page view and API operation, with the SQL each one executed and how long
                  every step took. Grouped by navigation — a page view followed by everything that
                  ran on that page. Enable “Performance Logging” in Platform settings to collect.
                </CardDescription>
              </div>
              {canView && (
                <Button
                  variant="danger"
                  size="sm"
                  className="shrink-0"
                  loading={clearing}
                  disabled={clearing || loading}
                  onClick={() => void clearAll()}
                >
                  Clear all logs
                </Button>
              )}
            </div>

            {!canView && (
              <Alert tone="error">You need the logs.view permission to view logs.</Alert>
            )}
            {error && <Alert tone="error">{error}</Alert>}

            {canView && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Select
                    label="Day"
                    options={dayOptions}
                    value={dayOptions.find((o) => o.value === day) ?? null}
                    onChange={(o) => setDay(o?.value ?? "")}
                    placeholder="No logs yet"
                  />
                  <Select
                    label="Hour"
                    options={hourOptions}
                    value={hourOptions.find((o) => o.value === hour) ?? hourOptions[0]}
                    onChange={(o) => setHour(o?.value ?? "")}
                  />
                  <Select
                    label="Type"
                    options={typeOptions}
                    value={typeOptions.find((o) => o.value === type) ?? typeOptions[0]}
                    onChange={(o) => setType(o?.value ?? "")}
                  />
                  <form
                    className="flex items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      reload(0, false);
                    }}
                  >
                    <Input
                      label="Route contains"
                      placeholder="/products"
                      value={route}
                      onChange={(e) => setRoute(e.target.value)}
                    />
                    <Input
                      label="Min ms"
                      placeholder="0"
                      inputMode="numeric"
                      className="w-24"
                      value={minMs}
                      onChange={(e) => setMinMs(e.target.value)}
                    />
                    <Button type="submit" size="sm" disabled={loading}>
                      Filter
                    </Button>
                  </form>
                </div>

                <p className="text-xs text-[var(--text-muted)]">
                  {loading ? "Loading…" : `${total} record${total === 1 ? "" : "s"}`}
                  {day && ` · ${day}`}
                  {hour !== "" && ` · ${hour}:00`}
                </p>
              </>
            )}
          </CardBody>
        </Card>

        {canView &&
          groups.map((g) => {
            const pv = g.pageview;
            return (
              <Card key={g.key}>
                <CardBody className="space-y-3">
                  {/* Navigation header */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        badge,
                        pv?.navType === "full"
                          ? "bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-300"
                          : "bg-primary-100 text-primary-800 dark:bg-primary-950 dark:text-primary-300",
                      )}
                    >
                      {pv ? (pv.navType === "full" ? "FULL LOAD" : "SPA NAV") : "REQUESTS"}
                    </span>
                    <span className="font-mono text-sm font-semibold">
                      {pv?.page ?? g.operations[0]?.page ?? "(unknown page)"}
                    </span>
                    {pv && (
                      <span className={cn("text-sm", msTone(pv.durationMs))}>
                        {fmtMs(pv.durationMs)}
                      </span>
                    )}
                    <span className="ml-auto text-xs text-[var(--text-muted)]">
                      {fmtTime((pv ?? g.operations[0]).t)}
                    </span>
                  </div>

                  {/* Full-load vitals */}
                  {pv?.navType === "full" && (
                    <div className="flex flex-wrap gap-2 text-[11px] text-[var(--text-muted)]">
                      {pv.ttfbMs != null && <span>TTFB {fmtMs(pv.ttfbMs)}</span>}
                      {pv.fcpMs != null && <span>· FCP {fmtMs(pv.fcpMs)}</span>}
                      {pv.lcpMs != null && <span>· LCP {fmtMs(pv.lcpMs)}</span>}
                      {pv.domReadyMs != null && <span>· DOM {fmtMs(pv.domReadyMs)}</span>}
                    </div>
                  )}

                  {/* Operations that ran on this navigation */}
                  {g.operations.length > 0 && (
                    <div className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
                      {g.operations.map((op, i) => {
                        const id = `${g.key}-${i}`;
                        const open = expanded.has(id);
                        return (
                          <div key={id}>
                            <button
                              type="button"
                              onClick={() => toggle(id)}
                              className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--surface-muted)]"
                            >
                              <span className="text-[var(--text-muted)]">{open ? "▾" : "▸"}</span>
                              <span className="font-mono font-medium">{op.op}</span>
                              {op.errorCode && (
                                <span className={cn(badge, "bg-danger/10 text-danger")}>
                                  {op.errorCode}
                                </span>
                              )}
                              <span className="ml-auto flex items-center gap-3 text-xs">
                                <span className={msTone(op.serverMs)}>
                                  server {fmtMs(op.serverMs)}
                                </span>
                                <span className="text-[var(--text-muted)]">
                                  sql {fmtMs(op.queryMs)} · {op.queries?.length ?? 0} quer
                                  {(op.queries?.length ?? 0) === 1 ? "y" : "ies"}
                                </span>
                                <span className="text-[var(--text-muted)]">{fmtTime(op.t)}</span>
                              </span>
                            </button>
                            {open && (
                              <div className="space-y-1.5 border-t border-[var(--border)] bg-[var(--surface-muted)]/60 px-3 py-2">
                                {(op.queries?.length ?? 0) === 0 && (
                                  <p className="text-xs text-[var(--text-muted)]">
                                    No SQL executed.
                                  </p>
                                )}
                                {op.queries?.map((q, qi) => (
                                  <div key={qi} className="flex items-start gap-2">
                                    <span
                                      className={cn(
                                        "mt-0.5 shrink-0 text-[11px] tabular-nums",
                                        msTone(q.ms),
                                      )}
                                    >
                                      {fmtMs(q.ms)}
                                    </span>
                                    <code className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[var(--text)]">
                                      {q.sql}
                                    </code>
                                  </div>
                                ))}
                                <p className="pt-1 text-[10px] text-[var(--text-muted)]">
                                  {op.userId && <>user #{op.userId} · </>}
                                  {op.traceId && <>trace {op.traceId} · </>}nav{" "}
                                  {op.navId ?? "—"}
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}

        {canView && !loading && groups.length === 0 && !error && (
          <Card>
            <CardBody>
              <p className="text-sm text-[var(--text-muted)]">
                No records for this selection. Make sure “Performance Logging” is ON in Platform
                settings, then navigate around the app and refresh this page.
              </p>
            </CardBody>
          </Card>
        )}

        {canView && entries.length < total && (
          <div className="flex justify-center">
            <Button
              variant="outline"
              disabled={loading}
              onClick={() => reload(entries.length, true)}
            >
              Load more ({entries.length} of {total})
            </Button>
          </div>
        )}
    </div>
  );
}
