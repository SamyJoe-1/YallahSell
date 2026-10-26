"use client";

import * as React from "react";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { SkeletonCards } from "@/components/shell/Skeleton";
import {
  fetchCacheOverview,
  fetchFlushPlan,
  flushCache,
  type CacheGroup,
  type FlushPlan,
  type FlushResult,
  type RedisStats,
} from "@/lib/api/cache";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { cn } from "@/lib/cn";

/**
 * Cache management — the dashboard half of the flush system (the other half is
 * `npm run cache:flush` in the backend; both call the same guarded mutation).
 *
 * The interaction is deliberately two-step: pick a target, see the resolved
 * blast radius, then confirm. Most groups cascade — flushing one product has
 * to invalidate every list and homepage document that embeds it, because there
 * is no per-product key. A one-click button would hide that; this shows the
 * operator exactly which caches are about to be cleared before anything moves.
 */

const IMPACT_STYLES: Record<string, string> = {
  low: "bg-success/10 text-success border-success/30",
  medium: "bg-warning/10 text-[#9a6b00] dark:text-warning border-warning/30",
  high: "bg-danger/10 text-danger border-danger/30",
};

function ImpactBadge({ impact }: { impact: string }) {
  return (
    <span
      className={cn(
        "rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize",
        IMPACT_STYLES[impact] ?? IMPACT_STYLES.low,
      )}
    >
      {impact} impact
    </span>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3">
      <p className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">{label}</p>
      <p className="mt-0.5 font-display text-lg font-semibold text-[var(--text)]">{value}</p>
    </div>
  );
}

export default function CacheManagementPage() {
  const [stats, setStats] = React.useState<RedisStats | null>(null);
  const [groups, setGroups] = React.useState<CacheGroup[] | null>(null);
  /**
   * LOAD failures only — the page has nothing to show without the overview.
   * The two ACTIONS below (preview, flush) toast instead: the panel that
   * triggered them is still on screen and still explains itself.
   */
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [selected, setSelected] = React.useState<CacheGroup | null>(null);
  const [itemId, setItemId] = React.useState("");
  const [plan, setPlan] = React.useState<FlushPlan | null>(null);
  const [planning, setPlanning] = React.useState(false);
  const [flushing, setFlushing] = React.useState(false);
  const [result, setResult] = React.useState<FlushResult | null>(null);

  // The review panel and the result banner render at the TOP of the page, but
  // the button that triggers them can be several cards down. Without this, an
  // operator clicks "Review flush" on a lower card and the screen appears not
  // to change at all — the confirmation they need is off-screen above them.
  const panelRef = React.useRef<HTMLDivElement>(null);
  const resultRef = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(async () => {
    try {
      const data = await fetchCacheOverview();
      setStats(data.redisStats);
      setGroups(data.cacheGroups);
      setLoadError(null);
    } catch (e) {
      setLoadError(friendlyMessage(e).message);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Bring whichever panel just appeared into view.
  React.useEffect(() => {
    if (plan) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [plan]);

  React.useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [result]);

  /** One failure shape for both actions on this page. */
  const fail = (e: unknown, title: string): void => {
    const { message, reference } = friendlyMessage(e);
    notify.error(message, { title, reference: reference ?? undefined });
  };

  const preview = async (group: CacheGroup) => {
    setSelected(group);
    setResult(null);
    setPlan(null);
    setPlanning(true);
    try {
      const id = group.itemAddressable && itemId.trim() ? itemId.trim() : undefined;
      setPlan(await fetchFlushPlan(group.id, id));
    } catch (e) {
      fail(e, "Could not read the flush plan");
    } finally {
      setPlanning(false);
    }
  };

  const confirm = async () => {
    if (!selected || !plan) return;
    setFlushing(true);
    try {
      const res = await flushCache(selected.id, plan.itemId ?? undefined);
      setResult(res);
      setPlan(null);
      notify.success(`Flushed ${selected.label}`);
      // Key counts just changed — re-read them rather than showing stale numbers
      // on a page whose entire job is telling the truth about cache state.
      await load();
    } catch (e) {
      fail(e, "The flush failed");
    } finally {
      setFlushing(false);
    }
  };

  const cancel = () => {
    setPlan(null);
    setSelected(null);
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--text)]">
          Cache management
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--text-muted)]">
          Clear cached data after editing the database directly. Each flush clears Redis, re-warms
          the homepage, then refreshes the public storefront — in that order, so no visitor pays for
          the rebuild.
        </p>
      </div>

      {loadError && (
        <Alert tone="error" title="Something went wrong">
          {loadError}
        </Alert>
      )}

      {stats && !stats.up && (
        <Alert tone="warning" title="Redis is unreachable">
          The API is reading straight from MySQL right now. Nothing can be flushed until the cache
          is back — and the database is carrying the full read load in the meantime.
        </Alert>
      )}

      {stats && (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatTile label="Redis" value={stats.up ? "Connected" : "Down"} />
          <StatTile label="Total keys" value={stats.totalKeys.toLocaleString()} />
          <StatTile label="Memory used" value={stats.usedMemory} />
        </div>
      )}

      {/* ── Result banner ─────────────────────────────────────────────────── */}
      {result && (
        <div ref={resultRef}>
        <Alert tone={result.ok ? "success" : "warning"} title="Flush complete">
          <div className="space-y-1">
            <p>
              <strong>{result.keysDeleted.toLocaleString()}</strong> keys deleted
              {result.versionsBumped.length > 0 && (
                <> · namespaces bumped: {result.versionsBumped.join(", ")}</>
              )}
              {result.rewarmed && <> · homepage re-warmed</>} · {result.durationMs}ms
            </p>
            <p className="text-[13px] opacity-90">{result.storefront}</p>
            {result.warnings.map((w) => (
              <p key={w} className="text-[13px] opacity-90">
                ⚠ {w}
              </p>
            ))}
          </div>
        </Alert>
        </div>
      )}

      {/* ── Confirmation step ─────────────────────────────────────────────── */}
      {plan && selected && (
        <div ref={panelRef}>
        <Card solid>
          <CardBody className="space-y-4">
            <div>
              <CardTitle>
                Flush “{selected.label}”
                {plan.itemId && <> · item {plan.itemId}</>}
              </CardTitle>
              <CardDescription>
                Review what this touches before it runs. Nothing has been flushed yet.
              </CardDescription>
            </div>

            {plan.warnings.map((w) => (
              <Alert key={w} tone="warning">
                {w}
              </Alert>
            ))}

            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {plan.steps.map((s) => (
                <li
                  key={s.groupId}
                  className="min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5"
                >
                  <p className="text-sm font-medium text-[var(--text)]">{s.label}</p>
                  <p className="text-[13px] text-[var(--text-muted)]">{s.action}</p>
                  {[...s.patterns, ...s.keys].length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {[...s.patterns, ...s.keys].map((p) => (
                        <code
                          key={p}
                          className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]"
                        >
                          {p}
                        </code>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>

            <div className="space-y-1 text-[13px] text-[var(--text-muted)]">
              {plan.rewarm && <p>· Homepage documents are rebuilt before this returns.</p>}
              {plan.nextTags.length > 0 && (
                <p>· Storefront tags refreshed afterwards: {plan.nextTags.join(", ")}</p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="danger" loading={flushing} onClick={confirm}>
                Flush now
              </Button>
              <Button variant="ghost" onClick={cancel} disabled={flushing}>
                Cancel
              </Button>
            </div>
          </CardBody>
        </Card>
        </div>
      )}

      {/* ── The cache map ─────────────────────────────────────────────────── */}
      <div className="grid gap-4 md:grid-cols-2">
        {groups?.map((g) => {
          const isSelected = selected?.id === g.id && Boolean(plan);
          return (
            <Card key={g.id} className={cn(isSelected && "ring-2 ring-[var(--ring)]")}>
              <CardBody className="flex h-full flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">{g.label}</CardTitle>
                    <code className="font-mono text-[11px] text-[var(--text-muted)]">{g.id}</code>
                  </div>
                  <ImpactBadge impact={g.impact} />
                </div>

                <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
                  {g.description}
                </p>

                <div className="mt-auto space-y-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--text-muted)]">
                    <span>
                      {g.keyCount === null ? (
                        "—"
                      ) : (
                        <>
                          <strong className="text-[var(--text)]">
                            {g.keyCount.toLocaleString()}
                            {g.countTruncated && "+"}
                          </strong>{" "}
                          keys cached
                        </>
                      )}
                    </span>
                    {g.cascades.length > 0 && <span>also flushes {g.cascades.length} more</span>}
                  </div>

                  {g.itemAddressable && (
                    <Input
                      placeholder="Optional id (e.g. 595) — leave empty to flush all"
                      value={selected?.id === g.id ? itemId : ""}
                      onFocus={() => setSelected(g)}
                      onChange={(e) => {
                        setSelected(g);
                        setItemId(e.target.value);
                      }}
                    />
                  )}

                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    loading={planning && selected?.id === g.id}
                    disabled={flushing}
                    onClick={() => void preview(g)}
                  >
                    Review flush
                  </Button>
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>

      {!groups && !loadError && (
        <SkeletonCards count={6} label="Loading cache map…" />
      )}

      <Card>
        <CardBody className="space-y-2">
          <CardTitle className="text-base">From the terminal</CardTitle>
          <CardDescription>
            The same operations, over the same guarded API — useful right after a manual SQL fix.
          </CardDescription>
          <pre className="overflow-x-auto rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-4 font-mono text-[12px] leading-relaxed text-[var(--text-muted)]">
{`npm run cache:ls                     # what's cached right now
npm run cache:flush -- catalog       # flush a group
npm run cache:flush -- user 42       # flush one item
npm run cache:flush -- catalog --dry # preview only
npm run cache:flush -- all --yes     # everything, no prompt`}
          </pre>
        </CardBody>
      </Card>
    </div>
  );
}
