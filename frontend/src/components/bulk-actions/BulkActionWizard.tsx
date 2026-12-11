"use client";

import * as React from "react";
import Link from "next/link";
import { useDropzone } from "react-dropzone";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { Stepper } from "@/components/ui/Stepper";
import { Field } from "@/components/orders/ui";
import { ProgressOverlay } from "@/components/feedback/ProgressOverlay";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import type { ImportColumn, ParsedSheet } from "@/lib/api/order-intake";
import {
  BULK_CHUNK_ROWS,
  fetchBulkColumns,
  fetchBulkMerchants,
  parseBulkSheet,
  runBulkChunk,
  type BulkAction,
  type BulkMarket,
  type BulkOutcome,
  type BulkRow,
} from "@/lib/api/bulk-actions";
import { autoMap, type ColumnMap } from "@/components/orders/import/auto-map";
import { ColumnMapper } from "@/components/orders/import/ColumnMapper";
import { BulkResultDialog } from "./BulkResultDialog";
import { isExpiryRequiredRow, useExpiryPrompt } from "@/components/stock/ExpiryDatePrompt";

/**
 * Products ▸ Bulk actions — four steps, a clone of the order importer's shape.
 *
 *   1 ACTION   update price | update stock | update status (frozen once a file is loaded: the
 *              expected columns, the permission and the parser all follow it)
 *   2 UPLOAD   raw-bytes upload → grid of strings (real upload progress)
 *   3 MAPPING  their columns → ours. SKU or Product ID: at least one.
 *   4 CONFIRM  markets (dropshipping default, services optional + optional
 *              merchant), a summary, and the write.
 *
 * The write is chunked (BULK_CHUNK_ROWS per request). Each sheet row is its own
 * transaction on the server, so a failure in chunk 3 leaves chunks 1–2 applied —
 * partial success is the contract, and everything collected so far is shown.
 */

const UPLOAD_SHARE = 0.6;

export function BulkActionWizard() {
  const { t } = useI18n();
  const expiry = useExpiryPrompt();
  /** The progress overlay sits above modals; hidden while the expiry prompt asks. */
  const [askingExpiry, setAskingExpiry] = React.useState(false);
  const router = useAppRouter();
  const me = useDashboardUser();
  const perms = me?.permissions ?? [];
  // `products.bulk` opens the page; the per-action grant decides what runs.
  const canPrice = perms.includes("products.pricing");
  const canStock = perms.includes("products.stock");
  const canStatus = perms.includes("products.manage");

  const [step, setStep] = React.useState(0);
  const [action, setAction] = React.useState<BulkAction>("price");
  const [markets, setMarkets] = React.useState<BulkMarket[]>(["dropshipping"]);
  const [merchantId, setMerchantId] = React.useState("");
  const [merchantLabel, setMerchantLabel] = React.useState("");
  const [merchants, setMerchants] = React.useState<Array<{ id: string; label: string }>>([]);

  const [fields, setFields] = React.useState<ImportColumn[]>([]);
  const [file, setFile] = React.useState<File | null>(null);
  const [sheet, setSheet] = React.useState<ParsedSheet | null>(null);
  const [uploadPct, setUploadPct] = React.useState<number | null>(null);
  const [reading, setReading] = React.useState(false);
  const [map, setMap] = React.useState<ColumnMap>({});

  const [running, setRunning] = React.useState(false);
  const [phase, setPhase] = React.useState<"write" | "finish">("write");
  const [rowsDone, setRowsDone] = React.useState(0);
  const [result, setResult] = React.useState<{
    updated: number;
    unchanged: number;
    failed: number;
    skuRows: number;
    outcomes: BulkOutcome[];
  } | null>(null);

  const servicesOn = markets.includes("services");

  /* ── loads ────────────────────────────────────────────────────────────── */

  React.useEffect(() => {
    fetchBulkColumns(action)
      .then(setFields)
      .catch((e: unknown) => {
        setFields([]);
        notify.error(friendlyMessage(e).message);
      });
  }, [action]);

  const searchMerchants = React.useCallback(
    (q: string) => {
      fetchBulkMerchants(action, q)
        .then(setMerchants)
        .catch(() => setMerchants([]));
    },
    [action],
  );
  React.useEffect(() => {
    if (servicesOn) searchMerchants("");
  }, [servicesOn, searchMerchants]);

  /* ── upload ───────────────────────────────────────────────────────────── */

  const onDrop = React.useCallback(
    (accepted: File[]) => {
      const picked = accepted[0];
      if (!picked) return;
      setFile(picked);
      setSheet(null);
      setUploadPct(0);
      setReading(false);

      parseBulkSheet(action, picked, (fraction) => {
        setUploadPct(fraction * UPLOAD_SHARE);
        if (fraction >= 1) setReading(true);
      })
        .then((parsed) => {
          setSheet(parsed);
          setUploadPct(null);
          setReading(false);
          setMap(autoMap(parsed.headers, fields));
          setStep(2);
        })
        .catch((e: unknown) => {
          setFile(null);
          setUploadPct(null);
          setReading(false);
          notify.error(e instanceof Error ? e.message : "That file could not be read.");
        });
    },
    [action, fields],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: {
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
      "application/vnd.ms-excel": [".xls", ".xlsx"],
      "text/csv": [".csv"],
    },
    disabled: uploadPct !== null || fields.length === 0,
  });

  /* ── derived ──────────────────────────────────────────────────────────── */

  const sample = React.useMemo(() => {
    if (!sheet) return [];
    const out: string[] = new Array(sheet.headers.length).fill("");
    for (const row of sheet.rows) {
      let complete = true;
      for (let i = 0; i < out.length; i++) {
        if (out[i]) continue;
        const v = (row.cells[i] ?? "").trim();
        if (v) out[i] = v;
        else complete = false;
      }
      if (complete) break;
    }
    return out;
  }, [sheet]);

  const has = (key: string): boolean => map[key] !== null && map[key] !== undefined;
  const hasKey = has("sku") || has("product_id");
  const hasValue =
    action === "stock"
      ? has("stock")
      : action === "status"
        ? has("show_price") || has("show_stock") || has("visibility") || has("status")
        : has("product_price") || has("selling_price") || has("upsell_price");

  /** The one thing blocking the mapping step, in words — or null. */
  const mapProblem: string | null = !hasKey
    ? t("bulk.needKey")
    : !hasValue
      ? t(action === "stock" ? "bulk.needStock" : action === "status" ? "bulk.needStatus" : "bulk.needValue")
      : null;

  /** Mapped once per (sheet, map) — never per render; this walks the whole file. */
  const mapped = React.useMemo<BulkRow[]>(() => {
    if (!sheet) return [];
    const at = (cells: string[], key: string): string => {
      const i = map[key];
      return i === null || i === undefined ? "" : (cells[i] ?? "").trim();
    };
    return sheet.rows.map((r) => ({
      row: r.sheetRow,
      sku: at(r.cells, "sku"),
      productId: at(r.cells, "product_id"),
      productPrice: at(r.cells, "product_price"),
      sellingPrice: at(r.cells, "selling_price"),
      upsellPrice: at(r.cells, "upsell_price"),
      stock: at(r.cells, "stock"),
      showPrice: at(r.cells, "show_price"),
      showStock: at(r.cells, "show_stock"),
      visibility: at(r.cells, "visibility"),
      status: at(r.cells, "status"),
    }));
  }, [sheet, map]);

  const mappedLabels = fields.filter((f) => has(f.key)).map((f) => f.label);

  /* ── run ──────────────────────────────────────────────────────────────── */

  const start = async (): Promise<void> => {
    if (markets.length === 0 || mapProblem) return;
    setRunning(true);
    setPhase("write");
    setRowsDone(0);

    // Outside the try: a failure mid-run must still report what already landed.
    const outcomes: BulkOutcome[] = [];
    let updated = 0;
    let unchanged = 0;
    let failed = 0;

    try {
      const send = (chunk: BulkRow[]) =>
        runBulkChunk({
          action,
          markets,
          merchantId: servicesOn && merchantId ? merchantId : null,
          rows: chunk,
        });
      for (let i = 0; i < mapped.length; i += BULK_CHUNK_ROWS) {
        const rows = mapped.slice(i, i + BULK_CHUNK_ROWS);
        const res = await send(rows);
        updated += res.updated;
        unchanged += res.unchanged;
        failed += res.failed;
        outcomes.push(...res.outcomes);
        setRowsDone(i + rows.length);
      }
      // Perishable products: rows that RAISE stock are refused until they carry
      // the expiry of the added units. Collected across ALL chunks, asked ONCE
      // (one date for all + optional per-row overrides), then only those rows
      // are re-sent; their new outcomes replace the refusals.
      const needDate =
        action === "stock" ? outcomes.filter((o) => o.status === "failed" && isExpiryRequiredRow(o.message)) : [];
      if (needDate.length > 0) {
        const byRow = new Map(mapped.map((r) => [r.row, r]));
        setAskingExpiry(true);
        const dates = await expiry.askAll(
          needDate.map((o) => {
            const r = byRow.get(o.row);
            const sku = r?.sku || r?.productId || "";
            return {
              key: String(o.row),
              skuCode: sku,
              qty: 0,
              label: t("per.promptBulkRow", { row: o.row, sku, stock: r?.stock ?? "" }),
            };
          }),
        );
        setAskingExpiry(false);
        if (dates) {
          const retry = needDate
            .map((o) => byRow.get(o.row))
            .filter((r): r is BulkRow => r !== undefined)
            .map((r) => ({ ...r, expiresAt: dates[String(r.row)] }));
          for (let i = 0; i < retry.length; i += BULK_CHUNK_ROWS) {
            const again = await send(retry.slice(i, i + BULK_CHUNK_ROWS));
            for (const o of again.outcomes) {
              const at = outcomes.findIndex((x) => x.row === o.row);
              if (at >= 0) {
                outcomes[at] = o;
                failed -= 1;
              } else outcomes.push(o);
            }
            updated += again.updated;
            unchanged += again.unchanged;
            failed += again.failed;
          }
        }
      }
      setPhase("finish");
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setRunning(false);
      if (outcomes.length > 0) {
        outcomes.sort((a, b) => a.row - b.row);
        setResult({
          updated,
          unchanged,
          failed,
          skuRows: outcomes.reduce((n, o) => n + o.changed, 0),
          outcomes,
        });
      }
    }
  };

  const saveReport = (): void => {
    if (!result) return;
    const esc = (v: string | number): string => {
      let s = String(v);
      // Spreadsheet formula injection: a cell that starts with = + - @ is code.
      if (/^[=+\-@]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [
      ["Row", "Status", "SKU rows changed", "SKU rows already equal", "Detail"].map(esc).join(","),
      ...result.outcomes.map((o) =>
        [o.row, o.status, o.changed, o.same, o.message ?? ""].map(esc).join(","),
      ),
    ];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bulk-${action}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runAnother = (): void => {
    setResult(null);
    setFile(null);
    setSheet(null);
    setMap({});
    setRowsDone(0);
    setStep(0);
  };

  /* ── render ───────────────────────────────────────────────────────────── */

  const STEPS = [
    { label: t("bulk.step.action") },
    { label: t("bulk.step.upload") },
    { label: t("bulk.step.mapping") },
    { label: t("bulk.step.confirm") },
  ];

  const canAdvance =
    (step === 0 && fields.length > 0) ||
    (step === 1 && Boolean(sheet)) ||
    (step === 2 && !mapProblem);

  const toggleMarket = (m: BulkMarket): void => {
    setMarkets((cur) => {
      const next = cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m];
      // The wizard never lets the last market be unticked: "no market" is not a
      // thing to confirm, and the server refuses it anyway.
      return next.length === 0 ? cur : next;
    });
    if (m === "services") {
      setMerchantId("");
      setMerchantLabel("");
    }
  };

  // Page gate. The API enforces the same grants; this just stops a user who
  // typed the URL from walking a wizard whose every call would be a 403.
  if (me && !perms.includes("products.bulk")) {
    return (
      <div className="mx-auto max-w-md pt-16 text-center">
        <h1 className="text-xl font-semibold">{t("bulk.title")}</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          You do not have permission to use bulk actions.
        </p>
        <Link href="/products" className="mt-4 inline-block text-sm underline">
          {t("bulk.goProducts")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3">
      {expiry.element}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t("bulk.title")}</h1>
        <Link href="/products" className="text-sm underline">
          {t("common.cancel")}
        </Link>
      </header>

      <Stepper
        steps={STEPS}
        current={step}
        onStepClick={sheet && !running ? (i) => setStep(Math.min(i, step)) : undefined}
      />

      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {step === 0 && (
          <div className="flex flex-col items-center gap-6 pb-2 pt-6">
            <div className="text-center">
              <h2 className="text-[17px] font-bold">{t("bulk.actionQuestion")}</h2>
              <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">{t("bulk.actionHint")}</p>
            </div>
            <div className="grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3">
              {(["price", "stock", "status"] as const).map((a) => {
                const on = a === action;
                const allowed = a === "price" ? canPrice : a === "stock" ? canStock : canStatus;
                return (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={on}
                    disabled={!allowed}
                    title={allowed ? undefined : "You do not have permission for this action."}
                    onClick={() => {
                      if (a !== action) {
                        setAction(a);
                        setFile(null);
                        setSheet(null);
                        setMap({});
                      }
                      setStep(1);
                    }}
                    className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 bg-[var(--surface)] p-6 text-center shadow-sm transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
                      on
                        ? "border-[var(--accent)] bg-[var(--surface-2)]"
                        : "border-[var(--border)] hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-md"
                    }`}
                  >
                    <span className="text-sm font-semibold">{t(`bulk.action.${a}`)}</span>
                    <span className="text-[12px] text-[var(--text-muted)]">
                      {t(`bulk.action.${a}Desc`)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="mx-auto flex max-w-2xl flex-col gap-5 pb-2 pt-6">
            <div className="text-center">
              <h2 className="text-[17px] font-bold">{t("bulk.uploadTitle")}</h2>
              <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">{t("bulk.uploadHint")}</p>
            </div>
            {uploadPct !== null ? (
              <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <p className="mb-2 text-[13px] font-semibold">
                  {file ? file.name : ""}
                </p>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
                  {reading ? (
                    <div className="cs-progress-sweep h-full w-1/3 rounded-full bg-[var(--brand)]" />
                  ) : (
                    <div
                      className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-200"
                      style={{ width: `${uploadPct * 100}%` }}
                    />
                  )}
                </div>
              </div>
            ) : (
              <div
                {...getRootProps()}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border-2 border-dashed px-4 py-12 text-center transition-colors ${
                  isDragActive
                    ? "border-primary-500 bg-primary-50/60 dark:bg-primary-900/20"
                    : "border-[var(--border)] hover:border-primary-300 hover:bg-[var(--surface-muted)]"
                }`}
              >
                <input {...getInputProps()} />
                <p className="text-sm font-semibold">
                  {file && sheet ? file.name : "Drop a file or click to choose"}
                </p>
                <p className="text-[11.5px] text-[var(--text-muted)]">.xlsx · .csv</p>
              </div>
            )}
          </div>
        )}

        {step === 2 && sheet && (
          <section className="space-y-3">
            <div>
              <h2 className="text-[15px] font-bold">{t("bulk.mapTitle")}</h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">{t("bulk.mapHint")}</p>
            </div>
            {mapProblem && (
              <p className="rounded-[var(--radius-md)] border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px] font-semibold text-[#9a6b00] dark:text-warning">
                {mapProblem}
              </p>
            )}
            <ColumnMapper
              fields={fields}
              headers={sheet.headers}
              sample={sample}
              value={map}
              onChange={setMap}
            />
          </section>
        )}

        {step === 3 && sheet && (
          <div className="space-y-8 pb-2 pt-6">
            <div>
              <h2 className="text-[17px] font-bold">{t("bulk.confirmTitle")}</h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">{t("bulk.confirmHint")}</p>
            </div>

            {action !== "status" && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
                {t("bulk.market")}
              </p>
              <div className="flex flex-wrap gap-3">
                {(["dropshipping", "services"] as const).map((m) => {
                  const on = markets.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggleMarket(m)}
                      className={`flex items-center gap-2.5 rounded-[var(--radius-lg)] border-2 px-4 py-3 text-[13px] font-semibold transition-all ${
                        on
                          ? "border-[var(--accent)] bg-[var(--surface-2)]"
                          : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]"
                      }`}
                    >
                      <span
                        className={`grid h-4 w-4 place-items-center rounded border ${
                          on ? "border-[var(--accent)] bg-[var(--accent)] text-primary-950" : "border-[var(--border)]"
                        }`}
                      >
                        {on && (
                          <svg width="10" height="10" viewBox="0 0 20 20" fill="currentColor">
                            <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z" />
                          </svg>
                        )}
                      </span>
                      {t(`bulk.market.${m}`)}
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            {action !== "status" && servicesOn && (
              <div className="max-w-md">
                <Field label={t("bulk.merchant")}>
                  <Select
                    isClearable
                    placeholder={t("bulk.allMerchants")}
                    onInputChange={(q, meta) => {
                      if (meta.action === "input-change") searchMerchants(q);
                    }}
                    value={merchantId ? { value: merchantId, label: merchantLabel } : null}
                    onChange={(o) => {
                      setMerchantId(o?.value ?? "");
                      setMerchantLabel(o?.label ?? "");
                    }}
                    options={merchants.map((m) => ({ value: m.id, label: m.label }))}
                  />
                </Field>
                <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">{t("bulk.merchantHint")}</p>
              </div>
            )}

            {action === "status" && (
              <p className="rounded-[var(--radius-md)] border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px] font-semibold text-[#9a6b00] dark:text-warning">
                {t("bulk.warnStatus")}
              </p>
            )}
            {action !== "status" && !has("sku") && (
              <p className="rounded-[var(--radius-md)] border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px] font-semibold text-[#9a6b00] dark:text-warning">
                {t("bulk.warnProductOnly")}
              </p>
            )}
            {action === "stock" && markets.length > 1 && (
              <p className="rounded-[var(--radius-md)] border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px] font-semibold text-[#9a6b00] dark:text-warning">
                {t("bulk.warnStock")}
              </p>
            )}

            <dl className="grid gap-x-8 sm:grid-cols-2">
              <Stat label={t("bulk.summaryRows")} value={sheet.totalRows.toLocaleString()} />
              <Stat label={t("bulk.summaryAction")} value={t(`bulk.action.${action}`)} />
              {action !== "status" && (
                <Stat
                  label={t("bulk.summaryMarkets")}
                  value={markets.map((m) => t(`bulk.market.${m}`)).join(" + ")}
                />
              )}
              {action !== "status" && servicesOn && (
                <Stat
                  label={t("bulk.summaryMerchant")}
                  value={merchantLabel || t("bulk.allMerchants")}
                />
              )}
              <Stat label={t("bulk.summaryColumns")} value={mappedLabels.join(", ") || "—"} />
            </dl>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
        <Button
          size="md"
          variant="outline"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0 || running}
        >
          {t("common.back")}
        </Button>
        {step < 3 ? (
          <Button
            size="md"
            variant="primary"
            onClick={() => setStep((s) => s + 1)}
            disabled={!canAdvance}
          >
            {t("common.next")}
          </Button>
        ) : (
          <Button
            size="md"
            variant="primary"
            onClick={() => void start()}
            disabled={running || markets.length === 0 || Boolean(mapProblem)}
          >
            {running && <Spinner />}
            {t("bulk.start", { n: (sheet?.totalRows ?? 0).toLocaleString() })}
          </Button>
        )}
      </footer>

      <ProgressOverlay
        open={running && !askingExpiry}
        title={t("bulk.progressTitle")}
        subtitle={t("bulk.progressSub")}
        activeKey={phase}
        phases={[
          {
            key: "write",
            label: t("bulk.phase.write"),
            detail: t("bulk.phaseDetail.write", {
              done: rowsDone.toLocaleString(),
              total: mapped.length.toLocaleString(),
            }),
          },
          { key: "finish", label: t("bulk.phase.finish") },
        ]}
        value={mapped.length > 0 ? rowsDone / mapped.length : 1}
        counter={t("bulk.phaseDetail.write", {
          done: rowsDone.toLocaleString(),
          total: mapped.length.toLocaleString(),
        })}
      />

      <BulkResultDialog
        open={result !== null}
        updated={result?.updated ?? 0}
        unchanged={result?.unchanged ?? 0}
        failed={result?.failed ?? 0}
        skuRows={result?.skuRows ?? 0}
        outcomes={result?.outcomes ?? []}
        onDownload={saveReport}
        onAnother={runAnother}
        onGoProducts={() => router.push("/products")}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border)] py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
        {label}
      </dt>
      <dd className="truncate text-[15px] font-bold text-[var(--text-heading)]">{value}</dd>
    </div>
  );
}
