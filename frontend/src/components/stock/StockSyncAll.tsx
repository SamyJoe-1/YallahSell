"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ProgressOverlay } from "@/components/feedback/ProgressOverlay";
import { AllocateDialog } from "@/components/stock/AllocateDialog";
import { cn } from "@/lib/cn";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchToAllocateCount } from "@/lib/api/sku-list";
import {
  applyStockChunk,
  downloadStockSyncReport,
  fetchStockSyncPlan,
  scanStockBatch,
  type StockSyncOutcome,
} from "@/lib/api/qs-stock-sync";

/**
 * QS stock — ADMIN ONLY. Two buttons on Stock Management:
 *
 *   Allocate    every physical SKU that still has units to allocate, in ONE
 *               window (badge = how many). Needs `stock.allocate`.
 *   Sync all    1) SCAN: compares every approved SKU with QS and builds a report
 *                  — it writes NOTHING (needs `stock.sync`);
 *               2) the REPORT pop-up: read it, download it, or close it;
 *               3) APPLY (needs `stock.sync-apply`, top-tier): writes exactly
 *                  what the scan found, after its own confirmation;
 *               4) anything left unallocated opens the Allocate window at once.
 *
 * The scan's findings live on the SERVER under a scan id; the browser only
 * says "apply scan X" — it can never send its own numbers.
 */

const nf = new Intl.NumberFormat("en-US");

type Phase = "scan" | "applied";

/** One report widget. EVERY widget has its OWN colour — six different hues, none reused. */
interface Tile {
  label: string;
  statuses: string[];
  box: string;
  num: string;
}
const TILES: Record<Phase, Tile[]> = {
  scan: [
    { label: "Will update", statuses: ["will_update"], box: "border-emerald-500/50 bg-emerald-500/15", num: "text-emerald-700 dark:text-emerald-300" },
    { label: "To allocate", statuses: ["will_allocate"], box: "border-violet-500/50 bg-violet-500/15", num: "text-violet-700 dark:text-violet-300" },
    { label: "Already match", statuses: ["unchanged"], box: "border-sky-500/50 bg-sky-500/15", num: "text-sky-700 dark:text-sky-300" },
    { label: "Not found on QS", statuses: ["not_found"], box: "border-amber-500/50 bg-amber-500/15", num: "text-amber-700 dark:text-amber-300" },
    { label: "Failed", statuses: ["qs_error", "conflict"], box: "border-rose-500/50 bg-rose-500/15", num: "text-rose-700 dark:text-rose-300" },
    { label: "Skipped", statuses: ["skipped", "no_account"], box: "border-slate-500/50 bg-slate-500/15", num: "text-slate-700 dark:text-slate-300" },
  ],
  applied: [
    { label: "Updated", statuses: ["updated"], box: "border-emerald-500/50 bg-emerald-500/15", num: "text-emerald-700 dark:text-emerald-300" },
    { label: "To allocate", statuses: ["unallocated"], box: "border-violet-500/50 bg-violet-500/15", num: "text-violet-700 dark:text-violet-300" },
    { label: "Already match", statuses: ["unchanged"], box: "border-sky-500/50 bg-sky-500/15", num: "text-sky-700 dark:text-sky-300" },
    { label: "Not found on QS", statuses: ["not_found"], box: "border-amber-500/50 bg-amber-500/15", num: "text-amber-700 dark:text-amber-300" },
    { label: "Failed / changed meanwhile", statuses: ["qs_error", "conflict"], box: "border-rose-500/50 bg-rose-500/15", num: "text-rose-700 dark:text-rose-300" },
    { label: "Skipped", statuses: ["skipped", "no_account"], box: "border-slate-500/50 bg-slate-500/15", num: "text-slate-700 dark:text-slate-300" },
  ],
};

/** A SKU the apply step would actually write (a `will_allocate` whose total already matches QS needs no write). */
const isChange = (o: StockSyncOutcome): boolean =>
  o.status === "will_update" || (o.status === "will_allocate" && o.before !== o.qsQuantity);

export function StockSyncAll({
  canSync,
  canApply,
  canAllocate,
  onDone,
}: {
  canSync: boolean;
  canApply: boolean;
  canAllocate: boolean;
  onDone: () => void;
}): React.JSX.Element {
  const [busy, setBusy] = React.useState<null | "scan" | "apply">(null);
  const [done, setDone] = React.useState(0);
  const [total, setTotal] = React.useState(0);
  const [view, setView] = React.useState<null | { phase: Phase; outcomes: StockSyncOutcome[] }>(null);
  const [downloading, setDownloading] = React.useState(false);
  /** The scan the open report belongs to — what Apply will write. */
  const scanRef = React.useRef<{ scanId: string; chunks: number } | null>(null);
  /** null = closed; [] = every SKU that still has something to allocate; ids = those. */
  const [allocate, setAllocate] = React.useState<string[] | null>(null);
  /** Shown once the (forced) allocation window is closed. */
  const afterAllocate = React.useRef<{ phase: Phase; outcomes: StockSyncOutcome[] } | null>(null);
  const [badge, setBadge] = React.useState<number | null>(null);

  const refreshBadge = React.useCallback((): void => {
    if (!canAllocate) return;
    fetchToAllocateCount().then(setBadge).catch(() => undefined);
  }, [canAllocate]);
  React.useEffect(refreshBadge, [refreshBadge]);

  // ── 1. SCAN (writes nothing) ──────────────────────────────────────────────
  const scan = async (): Promise<void> => {
    const choice = await popup.choose({
      type: "info",
      title: "Scan QS inventory?",
      message:
        "Every approved SKU is compared with QS and you get a report. Nothing is changed in your stock — you decide afterwards.",
      actions: [
        { key: "scan", label: "Scan", tone: "primary" },
        { key: "cancel", label: "Cancel", variant: "outline" },
      ],
    });
    if (choice !== "scan") return;
    const all: StockSyncOutcome[] = [];
    setBusy("scan");
    setDone(0);
    setTotal(0);
    try {
      const plan = await fetchStockSyncPlan();
      if (plan.skuListIds.length === 0) {
        notify.error("There are no approved admin product SKUs to scan.");
        return;
      }
      setTotal(plan.skuListIds.length);
      let chunk = 0;
      for (let i = 0; i < plan.skuListIds.length; i += plan.batchSize) {
        const part = plan.skuListIds.slice(i, i + plan.batchSize);
        all.push(...(await scanStockBatch(plan.scanId, chunk, part)));
        chunk++;
        setDone(Math.min(i + part.length, plan.skuListIds.length));
      }
      scanRef.current = { scanId: plan.scanId, chunks: chunk };
      setView({ phase: "scan", outcomes: all });
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(null);
    }
  };

  // ── 3. APPLY (needs stock.sync-apply) ─────────────────────────────────────
  const apply = async (): Promise<void> => {
    if (!view || !scanRef.current) return;
    const changes = view.outcomes.filter(isChange).length;
    const choice = await popup.choose({
      type: "error",
      title: `Apply ${nf.format(changes)} stock change${changes === 1 ? "" : "s"} from QS?`,
      message:
        "This WRITES real stock for those SKUs, exactly as the report shows. Every change is logged under your name. SKUs that changed since the scan are skipped.",
      actions: [
        { key: "apply", label: `Apply ${nf.format(changes)} change${changes === 1 ? "" : "s"}`, tone: "danger" },
        { key: "cancel", label: "Cancel", variant: "outline" },
      ],
    });
    if (choice !== "apply") return;
    const { scanId, chunks } = scanRef.current;
    const applied: StockSyncOutcome[] = [];
    setBusy("apply");
    setDone(0);
    setTotal(chunks);
    try {
      for (let c = 0; c < chunks; c++) {
        applied.push(...(await applyStockChunk(scanId, c)));
        setDone(c + 1);
      }
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(null);
    }
    if (applied.length === 0) return;
    // What the person sees now: the scan's untouched rows + what was written.
    const byList = new Map(applied.map((o) => [o.skuListId, o]));
    const merged = view.outcomes.map((o) => byList.get(o.skuListId) ?? o);
    scanRef.current = null;
    onDone();
    refreshBadge();
    const result = { phase: "applied" as Phase, outcomes: merged };
    const toAllocate = merged.filter((o) => o.status === "unallocated").map((o) => o.skuListId);
    if (toAllocate.length > 0 && canAllocate) {
      // Several owners share these SKUs — their units are not assigned yet. Open
      // the Allocate window NOW; the report follows when it is closed.
      afterAllocate.current = result;
      setView(null);
      setAllocate(toAllocate);
    } else {
      setView(result);
    }
  };

  const save = async (): Promise<void> => {
    if (!view) return;
    setDownloading(true);
    try {
      await downloadStockSyncReport(view.outcomes);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "The report could not be built.");
    } finally {
      setDownloading(false);
    }
  };

  const count = (statuses: string[]): number =>
    (view?.outcomes ?? []).filter((o) => statuses.includes(o.status)).length;
  const changes = (view?.outcomes ?? []).filter(isChange).length;

  return (
    <>
      <div className="flex items-center gap-1.5">
        {canAllocate && (
          <Button
            size="sm"
            variant="primary"
            className="h-7 gap-1.5 px-2.5 text-xs"
            onClick={() => setAllocate([])}
            disabled={busy !== null}
          >
            Allocate
            {badge !== null && badge > 0 && (
              <span className="rounded-full bg-white/25 px-1.5 text-[10.5px] font-bold tabular-nums">{badge}</span>
            )}
          </Button>
        )}
        {canSync && (
          <Button size="sm" variant="warning" className="h-7 px-2.5 text-xs" onClick={() => void scan()} disabled={busy !== null}>
            Sync all
          </Button>
        )}
      </div>

      <AllocateDialog
        open={allocate !== null}
        ids={allocate && allocate.length ? allocate : undefined}
        onlyUnallocated={allocate !== null && allocate.length === 0}
        onClose={() => {
          setAllocate(null);
          refreshBadge();
          if (afterAllocate.current) {
            setView(afterAllocate.current);
            afterAllocate.current = null;
          }
        }}
        onDone={() => {
          onDone();
          refreshBadge();
        }}
      />

      <ProgressOverlay
        open={busy !== null}
        title={busy === "apply" ? "Applying the scan to stock" : "Scanning QS inventory"}
        subtitle={busy === "apply" ? "Writing exactly what the scan found." : "Reading QS — nothing is changed."}
        activeKey="run"
        phases={[
          {
            key: "run",
            label: busy === "apply" ? "Updating stock" : "Comparing with QS",
            detail: busy === "apply" ? `${nf.format(done)} of ${nf.format(total)} batches` : `${nf.format(done)} of ${nf.format(total)} SKUs`,
          },
        ]}
        value={total > 0 ? done / total : undefined}
        counter={
          total > 0
            ? busy === "apply"
              ? `${nf.format(done)} of ${nf.format(total)} batches`
              : `${nf.format(done)} of ${nf.format(total)} SKUs`
            : undefined
        }
      />

      <Modal
        open={view !== null}
        onClose={() => setView(null)}
        title={view?.phase === "applied" ? "Stock updated" : "Scan report — nothing has been changed"}
        description={`${nf.format(view?.outcomes.length ?? 0)} SKUs ${view?.phase === "applied" ? "processed" : "compared with QS"}`}
        footer={
          <>
            <Button size="sm" variant="outline" onClick={() => setView(null)}>
              Close
            </Button>
            <Button size="sm" variant="warning" loading={downloading} onClick={() => void save()}>
              Download report
            </Button>
            {view?.phase === "scan" && changes > 0 && canApply && (
              <Button size="sm" variant="danger" onClick={() => void apply()}>
                Apply {nf.format(changes)} change{changes === 1 ? "" : "s"}
              </Button>
            )}
          </>
        }
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {(view ? TILES[view.phase] : []).map((t) => (
            <div key={t.label} className={cn("rounded-[var(--radius-md)] border px-3 py-3 text-center", t.box)}>
              <p className={cn("text-[24px] font-[800] leading-none tabular-nums", t.num)}>{nf.format(count(t.statuses))}</p>
              <p className="mt-1.5 text-[11px] font-semibold text-[var(--text-body)]">{t.label}</p>
            </div>
          ))}
        </div>
        {view?.phase === "scan" && changes > 0 && !canApply && (
          <p className="mt-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
            {nf.format(changes)} SKU{changes === 1 ? "" : "s"} would change. Applying a scan to stock needs the
            separate <code>stock.sync-apply</code> permission, which you don&apos;t have — ask a super-admin.
          </p>
        )}
      </Modal>
    </>
  );
}
