"use client";

import * as React from "react";
import { FilterPanel } from "@/components/table/FilterPanel";
import type { TableState } from "@/components/table/types";
import { Button } from "@/components/ui/Button";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { fetchProducts } from "@/lib/api/admin";
import { pollExportJob, startExport, type ExportJob } from "@/lib/api/exports";
import { downloadUrl } from "@/lib/api-url";
import { authStore } from "@/lib/auth-store";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { useProductFilters } from "../useProductFilters";

const PLATFORMS = [{ key: "shopify", label: "Shopify" }] as const;

const FORMATS = [
  { value: "csv", label: "CSV" },
  { value: "xlsx", label: "XLSX" },
  { value: "pdf", label: "PDF" },
  { value: "xml", label: "XML" },
] as const;
type Format = (typeof FORMATS)[number]["value"];

const NO_FILTERS: TableState = {
  page: 1,
  perPage: 25,
  dir: "desc",
  datePreset: "all",
  values: {},
};

/** The same query string All Products would build for these filters. */
function toParams(s: TableState): URLSearchParams {
  const q = new URLSearchParams({ date: s.datePreset });
  if (s.dateFrom) q.set("from", s.dateFrom);
  if (s.dateTo) q.set("to", s.dateTo);
  for (const [key, value] of Object.entries(s.values)) {
    for (const v of [value].flat()) if (v) q.append(key, v);
  }
  return q;
}

function saveFile(file: { url: string; name: string }): void {
  const a = document.createElement("a");
  a.href = file.url;
  a.download = file.name;
  a.click();
}

function ShopifyIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 7h14l1.2 14H3.8L5 7Z" fill="#95BF47" />
      <path d="M8.5 9V6.5a3.5 3.5 0 0 1 7 0V9" stroke="#5E8E3E" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M14.2 12.4c-.5-.4-1.2-.6-1.9-.6-1.4 0-2.3.7-2.3 1.8 0 2 2.9 1.7 2.900 3 0 .5-.4.8-1.1.8-.8 0-1.5-.3-2-.8"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function ExportCenterPage() {
  const { t } = useI18n();
  const filters = useProductFilters();
  const [platform, setPlatform] = React.useState<string>("shopify");
  const [selection, setSelection] = React.useState<TableState>(NO_FILTERS);
  const [counting, setCounting] = React.useState(false);
  const [total, setTotal] = React.useState<number | null>(null);
  const [format, setFormat] = React.useState<Format>("csv");
  const [job, setJob] = React.useState<ExportJob | null>(null);
  const [running, setRunning] = React.useState(false);
  const [fetchingInventory, setFetchingInventory] = React.useState(false);
  /** The finished file, kept so it can be downloaded again. */
  const [file, setFile] = React.useState<{ url: string; name: string } | null>(null);

  React.useEffect(
    () => () => {
      if (file) URL.revokeObjectURL(file.url);
    },
    [file],
  );

  // Stops the polling loop once the page is left.
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const review = async (): Promise<void> => {
    setCounting(true);
    try {
      const page = await fetchProducts(toParams(selection));
      setJob(null);
      setFormat("csv");
      setTotal(page.pageInfo.total);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setCounting(false);
    }
  };

  /** Waits for the job and returns its file, or null if the page was left. */
  const collect = async (
    started: ExportJob,
    onProgress: (job: ExportJob) => void,
  ): Promise<{ url: string; name: string } | null> => {
    let next = started;
    onProgress(next);
    let failedPolls = 0;
    while (next.status !== "ready") {
      if (next.status === "failed") throw new Error(next.error ?? t("export.failed"));
      await new Promise((r) => setTimeout(r, 1200));
      if (!alive.current) return null;
      try {
        next = await pollExportJob(next.id);
        failedPolls = 0;
        onProgress(next);
      } catch (e) {
        // One dropped poll is a network blip; three in a row is a real failure.
        if (++failedPolls >= 3) throw e;
      }
    }
    // An authenticated GET, so it is fetched with the token, not linked to.
    const res = await fetch(downloadUrl(next.downloadUrl ?? ""), {
      headers: { Authorization: `Bearer ${authStore.access ?? ""}` },
    });
    if (!res.ok) throw new Error(t("export.downloadFailed"));
    return {
      url: URL.createObjectURL(await res.blob()),
      name: next.filename ?? `shopify-products.${format}`,
    };
  };

  const run = async (): Promise<void> => {
    setRunning(true);
    setFile(null);
    try {
      const started = await startExport("shopify-products", selection, undefined, format);
      const ready = await collect(started, setJob);
      if (!ready) return;
      setFile(ready);
      saveFile(ready);
    } catch (e) {
      setJob(null);
      notify.error(friendlyMessage(e).message);
    } finally {
      setRunning(false);
    }
  };

  const downloadInventory = async (): Promise<void> => {
    setFetchingInventory(true);
    try {
      const ready = await collect(await startExport("shopify-inventory", selection), () => undefined);
      if (!ready) return;
      saveFile(ready);
      setTimeout(() => URL.revokeObjectURL(ready.url), 60_000);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setFetchingInventory(false);
    }
  };

  const close = (): void => setTotal(null);
  const done = Boolean(job && file && !running);
  const percent = job?.percent ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-xl font-bold">{t("nav.exportCenter")}</h1>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {PLATFORMS.map((p) => {
          const on = platform === p.key;
          return (
            <button
              key={p.key}
              type="button"
              aria-pressed={on}
              onClick={() => setPlatform(p.key)}
              className={cn(
                "relative flex aspect-square flex-col items-center justify-center gap-3 rounded-[var(--radius-lg)] border-2 bg-[var(--surface)]",
                on ? "border-primary-600" : "border-[var(--border)]",
              )}
            >
              {on && (
                <span className="absolute end-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary-600 text-white">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
                    <path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              )}
              <ShopifyIcon />
              <span className="text-sm font-semibold">{p.label}</span>
            </button>
          );
        })}
      </div>

      <FilterPanel
        inline
        open
        onClose={() => undefined}
        filters={filters}
        state={NO_FILTERS}
        onApply={(values, date) =>
          setSelection({
            ...NO_FILTERS,
            values,
            datePreset: date.preset,
            dateFrom: date.from,
            dateTo: date.to,
          })
        }
        onClear={() => undefined}
        showDate
        t={t}
      />

      <div className="flex flex-col items-center gap-3">
        <Button className="h-14 w-full max-w-xs text-base" onClick={() => void review()} disabled={counting}>
          {counting && <Spinner />}
          {t("table.export")}
        </Button>
        {file && (
          <Button variant="outline" onClick={() => saveFile(file)}>
            {t("export.download")} {file.name}
          </Button>
        )}
      </div>

      <Modal
        open={total !== null}
        onClose={close}
        busy={false}
        size="sm"
        centered
        title={t("table.export")}
        footer={
          done ? (
            <>
              <Button size="sm" variant="outline" onClick={close}>
                {t("common.close")}
              </Button>
              <Button size="sm" onClick={() => file && saveFile(file)}>
                {t("export.download")}
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="outline" onClick={close} disabled={running}>
                Change filters
              </Button>
              <Button size="sm" onClick={() => void run()} disabled={running || !total}>
                {running && <Spinner />}
                Confirm
              </Button>
            </>
          )
        }
      >
        {job ? (
          <div className="space-y-2">
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                className="h-full rounded-full bg-primary-600 transition-[width] duration-300"
                style={{ width: `${percent}%` }}
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
              />
            </div>
            <p className="text-sm text-[var(--text-body)]">
              {done
                ? t("export.ready", { n: job.rowsDone })
                : t("export.progress", { done: job.rowsDone, total: job.rowsTotal || "…", pct: percent })}
            </p>
            {done && (
              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <p className="text-sm text-[var(--text-body)]">
                  In case of multiple locations
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => void downloadInventory()}
                  disabled={fetchingInventory}
                >
                  {fetchingInventory && <Spinner />}
                  Download inventory file
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-center">
              <span className="block text-4xl font-bold">{total}</span>
              <span className="text-sm text-[var(--text-body)]">products will be exported</span>
            </p>
            <Select
              value={FORMATS.find((f) => f.value === format)}
              onChange={(o) => o && setFormat(o.value as Format)}
              options={[...FORMATS]}
              isSearchable={false}
              aria-label="File type"
              menuPortalTarget={typeof document === "undefined" ? null : document.body}
              styles={{ menuPortal: (base) => ({ ...base, zIndex: 100 }) }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
