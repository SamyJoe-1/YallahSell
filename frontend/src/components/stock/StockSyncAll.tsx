"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ProgressOverlay } from "@/components/feedback/ProgressOverlay";
import { cn } from "@/lib/cn";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  downloadStockSyncReport,
  fetchStockSyncPlan,
  syncStockBatch,
  type StockSyncOutcome,
} from "@/lib/api/qs-stock-sync";

/**
 * Bulk Syncing — ONE button, no filters: every platform SKU of an approved
 * admin product is checked against QS (account by country, priority order) and
 * its stock set to QS's quantity when the SKU exists there.
 *
 * Driven from the browser in batches of the server's `batchSize`, so the bar is
 * a real fraction (same approach as the order importer). The outcomes stay in
 * memory and are posted back for the multi-tab .xlsx report.
 */

const nf = new Intl.NumberFormat("en-US");

const GROUPS: Array<{ label: string; statuses: string[]; tone: string }> = [
  { label: "Updated", statuses: ["updated"], tone: "border-success/30 bg-success/10" },
  { label: "Already matched", statuses: ["unchanged"], tone: "border-[var(--border)] bg-[var(--surface-sunken)]" },
  { label: "Not found on QS", statuses: ["not_found"], tone: "border-warning/30 bg-warning/10" },
  { label: "No QS account", statuses: ["no_account"], tone: "border-warning/30 bg-warning/10" },
  { label: "Failed", statuses: ["qs_error", "conflict"], tone: "border-danger/30 bg-danger/10" },
  { label: "Skipped", statuses: ["skipped"], tone: "border-[var(--border)] bg-[var(--surface-sunken)]" },
];

export function StockSyncAll({ onDone }: { onDone: () => void }): React.JSX.Element {
  const [running, setRunning] = React.useState(false);
  const [phase, setPhase] = React.useState<"plan" | "sync">("plan");
  const [done, setDone] = React.useState(0);
  const [total, setTotal] = React.useState(0);
  const [outcomes, setOutcomes] = React.useState<StockSyncOutcome[] | null>(null);
  const [downloading, setDownloading] = React.useState(false);

  const start = async (): Promise<void> => {
    const ok = await popup.confirm({
      type: "warning",
      title: "Sync ALL stock from QS?",
      message: "Matching stock between QS and our platform.",
      confirmText: "Start syncing",
      cancelText: "Cancel",
      showCancel: true,
    });
    if (!ok) return;

    const all: StockSyncOutcome[] = [];
    setRunning(true);
    setPhase("plan");
    setDone(0);
    setTotal(0);
    try {
      const plan = await fetchStockSyncPlan();
      if (plan.skuIds.length === 0) {
        notify.error("There are no approved admin product SKUs to sync.");
        return;
      }
      setTotal(plan.skuIds.length);
      setPhase("sync");
      for (let i = 0; i < plan.skuIds.length; i += plan.batchSize) {
        const part = plan.skuIds.slice(i, i + plan.batchSize);
        all.push(...(await syncStockBatch(part, true)));
        setDone(Math.min(i + part.length, plan.skuIds.length));
      }
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setRunning(false);
      // Whatever landed before a failure is real and reportable.
      if (all.length > 0) {
        setOutcomes(all);
        onDone();
      }
    }
  };

  const save = async (): Promise<void> => {
    if (!outcomes) return;
    setDownloading(true);
    try {
      await downloadStockSyncReport(outcomes);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "The report could not be built.");
    } finally {
      setDownloading(false);
    }
  };

  const count = (statuses: string[]): number =>
    (outcomes ?? []).filter((o) => statuses.includes(o.status)).length;

  return (
    <>
      <Button size="sm" variant="warning" className="h-7 px-2.5 text-xs" onClick={() => void start()} disabled={running}>
        Sync all
      </Button>

      <ProgressOverlay
        open={running}
        title="Syncing stock from QS"
        subtitle="Checking every approved SKU on its QS account."
        activeKey={phase}
        phases={[
          { key: "plan", label: "Collecting SKUs" },
          {
            key: "sync",
            label: "Checking QS & updating stock",
            detail: `${nf.format(done)} of ${nf.format(total)} SKUs`,
          },
        ]}
        value={phase === "plan" ? undefined : total > 0 ? done / total : undefined}
        counter={total > 0 ? `${nf.format(done)} of ${nf.format(total)} SKUs` : undefined}
      />

      <Modal
        open={outcomes !== null}
        onClose={() => setOutcomes(null)}
        title="Sync finished"
        description={`${nf.format(outcomes?.length ?? 0)} SKUs checked against QS`}
        footer={
          <>
            <Button size="sm" variant="outline" onClick={() => setOutcomes(null)}>
              Close
            </Button>
            <Button size="sm" variant="warning" loading={downloading} onClick={() => void save()}>
              Download report
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {GROUPS.map((g) => (
            <div
              key={g.label}
              className={cn("rounded-[var(--radius-md)] border px-3 py-2.5 text-center", g.tone)}
            >
              <p className="text-[22px] font-[800] leading-none tabular-nums text-[var(--text-heading)]">
                {nf.format(count(g.statuses))}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[var(--text-muted)]">{g.label}</p>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}
