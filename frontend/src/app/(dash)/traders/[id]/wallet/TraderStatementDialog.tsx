"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { downloadUrl } from "@/lib/api-url";
import { authStore } from "@/lib/auth-store";
import { pollExportJob, type ExportJob } from "@/lib/api/exports";
import { startTraderStatement } from "@/lib/api/trader-wallet";

const POLL_MS = 1200;
/** Give up after 20 minutes — a statement that long is a stuck job. */
const MAX_POLLS = (20 * 60 * 1000) / POLL_MS;

/**
 * Wallet statement for EXACTLY what the wallet table is filtered to — no
 * separate period picker. `query` is the table's own list query, snapshotted
 * at the click. The server builds an A4 PDF in the background; this dialog only
 * shows its real progress, and the finished PDF goes to `tab` — a tab the
 * caller opened inside the click itself, because a tab opened later (after an
 * async wait) is what popup blockers stop. If it was blocked, "Open PDF" does it.
 */
export function TraderStatementDialog({
  query,
  tab,
  onClose,
}: {
  /** The table's current query; null = closed. */
  query: URLSearchParams | null;
  tab: Window | null;
  onClose: () => void;
}) {
  const [job, setJob] = React.useState<ExportJob | null>(null);
  const [pdfUrl, setPdfUrl] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabRef = React.useRef<Window | null>(null);

  React.useEffect(() => {
    if (!query) return;
    tabRef.current = tab;
    let cancelled = false;
    let polls = 0;
    let failedPolls = 0;

    const fail = (message: string): void => {
      if (cancelled) return;
      notify.error(message, { title: "Trader statement" });
      if (tabRef.current && !tabRef.current.closed) tabRef.current.close();
      tabRef.current = null;
      onClose();
    };

    const open = async (j: ExportJob): Promise<void> => {
      if (!j.downloadUrl) return;
      const res = await fetch(downloadUrl(j.downloadUrl), {
        headers: { Authorization: `Bearer ${authStore.access ?? ""}` },
      });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      if (cancelled) return;
      setPdfUrl(url);
      if (tabRef.current && !tabRef.current.closed) {
        tabRef.current.location.href = url;
        tabRef.current = null;
      }
    };

    const tick = async (id: string): Promise<void> => {
      if (cancelled) return;
      polls += 1;
      if (polls > MAX_POLLS) return fail("The statement took too long. Narrow the filter.");
      try {
        const next = await pollExportJob(id);
        failedPolls = 0;
        if (cancelled) return;
        setJob(next);
        if (next.status === "ready") return void (await open(next));
        if (next.status === "failed") {
          return fail(next.error ?? "The statement could not be generated.");
        }
      } catch (e) {
        failedPolls += 1;
        if (failedPolls >= 3) return fail(friendlyMessage(e).message);
      }
      timer.current = setTimeout(() => void tick(id), POLL_MS);
    };

    startTraderStatement(query)
      .then((started) => {
        if (cancelled) return;
        setJob(started);
        timer.current = setTimeout(() => void tick(started.id), POLL_MS);
      })
      .catch((e: unknown) => fail(friendlyMessage(e).message));

    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setJob(null);
      setPdfUrl((u) => {
        if (u) URL.revokeObjectURL(u);
        return null;
      });
    };
  }, [query, tab, onClose]);

  const close = (): void => {
    if (tabRef.current && !tabRef.current.closed) tabRef.current.close();
    tabRef.current = null;
    onClose();
  };

  const pct = pdfUrl ? 100 : (job?.percent ?? 0);

  return (
    <Modal
      open={query !== null}
      onClose={close}
      size="sm"
      title="Print trader statement"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            {pdfUrl ? "Close" : "Cancel"}
          </Button>
          {pdfUrl && (
            <Button onClick={() => window.open(pdfUrl, "_blank", "noopener")}>
              Open PDF
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-2 text-sm">
        <p className="text-[13px] text-[var(--text-muted)]">
          Printing exactly what the wallet table is filtered to
          {job?.windowLabel ? ` (${job.windowLabel})` : ""}.
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
          <div
            className="h-full rounded-full bg-[var(--color-primary)] transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-xs tabular-nums text-[var(--text-muted)]">
          {pdfUrl
            ? "Ready — the statement opened in a new tab."
            : job && job.rowsTotal > 0
              ? `${job.rowsDone.toLocaleString()} of ${job.rowsTotal.toLocaleString()} movements (${pct}%)`
              : "Calculating balances…"}
        </p>
      </div>
    </Modal>
  );
}
