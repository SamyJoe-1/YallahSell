"use client";

import * as React from "react";
import Link from "next/link";
import { Select } from "@/components/ui/Select";
import { useDropzone } from "react-dropzone";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { Stepper } from "@/components/ui/Stepper";
import { Field } from "@/components/orders/ui";
import { ProgressOverlay } from "@/components/feedback/ProgressOverlay";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useOrdersScope } from "@/lib/orders-scope";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchDialCodes, type DialCode } from "@/lib/api/geo";
import {
  fetchOrderMarketers,
  TYPE_LABEL,
  type OrderType,
} from "@/lib/api/orders";
import {
  downloadReport,
  downloadTemplate,
  fetchFeeProfiles,
  fetchImportColumns,
  importOrderChunk,
  parseSheet,
  planImport,
  type FeeProfileOption,
  type ImportColumn,
  type ImportGroup,
  type ImportOutcome,
  type ImportRow,
  type ImportScope,
  type ParsedSheet,
} from "@/lib/api/order-intake";
import { autoMap, missingRequired, type ColumnMap } from "./auto-map";
import { ColumnMapper } from "./ColumnMapper";
import { ImportResultDialog } from "./ImportResultDialog";

/**
 * Bulk order import — five steps, a two-phase upload and a chunked write.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE SHAPE OF THE WHOLE THING
 * ═════════════════════════════════════════════════════════════════════════════
 *
 *   1 TYPE     which half of the business these orders belong to. Frozen — it
 *              decides the stock pool, the starting status and the SKUs that
 *              can be matched at all.
 *   2 MARKET   one import is one country: the currency, the delivery fee and
 *              the product catalogue are all scoped to it.
 *   3 UPLOAD   the file goes to the API as raw bytes and comes back as a grid
 *              of strings. Two honest progress bars — the real XHR upload
 *              fraction, then an indeterminate one while the sheet is read,
 *              because nothing on the wire can report THAT half.
 *   4 MAPPING  their column names to ours. Seeded by `autoMap`, owned by them.
 *   5 CONFIRM  merchant, fee profile, and the counts they are about to commit.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHY THE WRITE IS TWO SERVER CALLS AND NOT ONE
 * ═════════════════════════════════════════════════════════════════════════════
 * `planOrderImport` sends ONLY the phone and reference of every row — ~80KB for
 * a 2,000-row file, with no customer detail in it — and answers with which
 * ORDER each row belongs to. Then the rows are chunked ON THOSE BOUNDARIES and
 * written.
 *
 * That indirection is not ceremony. Rows of one order (the same order repeated
 * per product) must never be split across two chunks, or one parcel becomes
 * two. The browser cannot do the grouping itself, because the same customer is
 * "+966 50 123 4567" on one row and "0501234567" on the next and only the
 * server's `phone.ts` knows they are one person — and `clients.phone_e164` is
 * UNIQUE, a constraint that is worth exactly nothing the moment a second
 * implementation of that rule exists in a browser.
 *
 * It also fails the whole thing EARLY: a fee profile for the wrong country is
 * caught before a single address is uploaded, not at row 1,900.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ PARTIAL SUCCESS IS THE CONTRACT, AND THE UI SAYS SO
 * ═════════════════════════════════════════════════════════════════════════════
 * Each chunk is its own transaction on the server. If chunk 3 fails, chunks 1–2
 * are imported and stay imported — so this component keeps every outcome it has
 * collected and shows the result dialog anyway. Throwing that away to render a
 * red banner would leave the operator with 1,000 orders in the system and no
 * record of which.
 */

const TYPES: OrderType[] = [
  "drop_shipping",
  "call_center",
  "logistic",
  "full_operation",
];

/**
 * Rows per request. Mirrors `IMPORT_CHUNK_ROWS` on the server.
 *
 * Not a performance knob — the server handles 2,000 in one breath. It is a
 * PROGRESS knob and a body-size bound: four requests for a 2,000-row sheet is
 * four honest progress ticks instead of one spinner that either finishes or
 * doesn't.
 */
const CHUNK_ROWS = 500;

/** Where the upload bar stops and the "reading" phase begins. */
const UPLOAD_SHARE = 0.6;

type Phase = "plan" | "write" | "finish";

export function OrderImportWizard() {
  const { t } = useI18n();
  const router = useAppRouter();
  const { base } = useOrdersScope();

  const [step, setStep] = React.useState(0);

  /* ── Scope ─────────────────────────────────────────────────────────── */
  const [type, setType] = React.useState<OrderType>("drop_shipping");
  const [countryId, setCountryId] = React.useState("");
  const [merchantId, setMerchantId] = React.useState("");
  const [merchantLabel, setMerchantLabel] = React.useState("");
  const [feeProfileId, setFeeProfileId] = React.useState("");

  const [countries, setCountries] = React.useState<DialCode[]>([]);
  const [merchants, setMerchants] = React.useState<
    Array<{ id: string; label: string }>
  >([]);
  const [profiles, setProfiles] = React.useState<FeeProfileOption[]>([]);

  /* ── File ──────────────────────────────────────────────────────────── */
  const [fields, setFields] = React.useState<ImportColumn[]>([]);
  const [file, setFile] = React.useState<File | null>(null);
  const [sheet, setSheet] = React.useState<ParsedSheet | null>(null);
  const [uploadPct, setUploadPct] = React.useState<number | null>(null);
  const [reading, setReading] = React.useState(false);
  const [map, setMap] = React.useState<ColumnMap>({});

  /* ── Run ───────────────────────────────────────────────────────────── */
  const [running, setRunning] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>("plan");
  const [ordersTotal, setOrdersTotal] = React.useState(0);
  const [ordersDone, setOrdersDone] = React.useState(0);
  const [result, setResult] = React.useState<{
    created: number;
    skipped: number;
    outcomes: ImportOutcome[];
  } | null>(null);
  const [downloading, setDownloading] = React.useState(false);

  const needsProfile = type !== "drop_shipping";

  /* ══════════════════════════════════════════════════════════════════════
   * LOADS
   * ══════════════════════════════════════════════════════════════════════ */

  React.useEffect(() => {
    fetchImportColumns()
      .then(setFields)
      .catch(() => setFields([]));

    // Reuses the dial-code document: it already carries every active country,
    // which is exactly the set an import may target.
    fetchDialCodes()
      .then((rows) => {
        setCountries(rows);
        // Saudi Arabia by default — it is where the volume is, per the spec.
        const sa = rows.find((r) => r.phoneCode === "966") ?? rows[0];
        if (sa) setCountryId((c) => c || String(sa.countryId));
      })
      .catch(() => setCountries([]));
  }, []);

  const searchMerchants = React.useCallback((q: string) => {
    fetchOrderMarketers(q)
      .then(setMerchants)
      .catch(() => setMerchants([]));
  }, []);
  React.useEffect(() => searchMerchants(""), [searchMerchants]);

  React.useEffect(() => {
    setFeeProfileId("");
    if (!countryId) {
      setProfiles([]);
      return;
    }
    // 098: drop-shipping gets its PRIVATE profiles only ([] for most countries,
    // which hides the optional picker — the default flow is unchanged).
    fetchFeeProfiles(type, Number(countryId))
      .then(setProfiles)
      .catch(() => setProfiles([]));
  }, [type, countryId, needsProfile]);

  /* ══════════════════════════════════════════════════════════════════════
   * STEP 3 — UPLOAD
   * ══════════════════════════════════════════════════════════════════════ */

  const onDrop = React.useCallback(
    (accepted: File[]) => {
      const picked = accepted[0];
      if (!picked) return;

      setFile(picked);
      setSheet(null);
      setUploadPct(0);
      setReading(false);

      parseSheet(picked, (fraction) => {
        setUploadPct(fraction * UPLOAD_SHARE);
        // The upload is done; the server is now reading the workbook and
        // nothing on the wire can report THAT. The bar stops being a fraction
        // and says so, rather than creeping on a timer — a bar that lies once
        // is a bar nobody believes again.
        if (fraction >= 1) setReading(true);
      })
        .then((parsed) => {
          setSheet(parsed);
          setUploadPct(null);
          setReading(false);

          setMap(autoMap(parsed.headers, fields));
          setStep(3);
        })
        .catch((e: unknown) => {
          setFile(null);
          setUploadPct(null);
          setReading(false);
          notify.error(
            e instanceof Error ? e.message : "That file could not be read.",
          );
        });
    },
    [fields],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: {
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
        ".xlsx",
      ],
      "application/vnd.ms-excel": [".xls", ".xlsx"],
      "text/csv": [".csv"],
    },
    disabled: uploadPct !== null,
  });

  const getTemplate = async (): Promise<void> => {
    try {
      await downloadTemplate();
    } catch (e) {
      notify.error(
        e instanceof Error ? e.message : "The template could not be built.",
      );
    }
  };

  /* ══════════════════════════════════════════════════════════════════════
   * DERIVED
   * ══════════════════════════════════════════════════════════════════════ */

  /** First non-empty value per column — the mapper's reassurance line. */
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

  const unmatched = React.useMemo(
    () => missingRequired(map, fields),
    [map, fields],
  );

  /**
   * Turn the parsed grid into our field names, once.
   *
   * Recomputed only when the mapping or the sheet changes — never per render:
   * this walks 2,000 rows × 12 fields, and doing it inside a render pass is
   * how a wizard that "works fine on my 50-row test file" locks the tab on a
   * real one.
   */
  const mapped = React.useMemo<ImportRow[]>(() => {
    if (!sheet) return [];
    const at = (cells: string[], key: string): string => {
      const i = map[key];
      return i === null || i === undefined ? "" : (cells[i] ?? "").trim();
    };
    return sheet.rows.map((r) => ({
      row: r.sheetRow,
      product: at(r.cells, "product"),
      name: at(r.cells, "name"),
      mobile: at(r.cells, "mobile"),
      address: at(r.cells, "address"),
      quantity: at(r.cells, "quantity"),
      codAmount: at(r.cells, "codAmount"),
      reference: at(r.cells, "reference") || null,
      city: at(r.cells, "city") || null,
      area: at(r.cells, "area") || null,
      note: at(r.cells, "note") || null,
      lat: at(r.cells, "lat") || null,
      lng: at(r.cells, "lng") || null,
      nationalAddress: at(r.cells, "nationalAddress") || null,
    }));
  }, [sheet, map]);

  const scope = React.useMemo<ImportScope>(
    () => ({
      type,
      merchantId,
      countryId: Number(countryId),
      feeProfileId: needsProfile ? Number(feeProfileId) : null,
      dropProfileId: !needsProfile && feeProfileId ? Number(feeProfileId) : null,
    }),
    [type, merchantId, countryId, feeProfileId, needsProfile],
  );

  const countryName =
    countries.find((c) => String(c.countryId) === countryId)?.nameEn ?? "—";

  const feeProfileName =
    profiles.find((p) => String(p.id) === feeProfileId)?.name ?? "—";

  /* ══════════════════════════════════════════════════════════════════════
   * THE RUN
   * ══════════════════════════════════════════════════════════════════════ */

  const start = async (): Promise<void> => {
    if (!merchantId) return void notify.error(t("intake.needMerchant"));
    if (needsProfile && !feeProfileId) {
      return void notify.error(t("intake.needProfile"));
    }
    if (unmatched.length > 0) {
      return void notify.error(t("intake.mapMissing", { n: unmatched.length }));
    }

    setRunning(true);
    setPhase("plan");
    setOrdersDone(0);
    setOrdersTotal(0);

    // Kept OUTSIDE the try: a failure mid-run must still be able to report
    // everything that was already written. See the header — partial success is
    // the contract, and discarding these would leave orders in the system with
    // no record of which.
    const outcomes: ImportOutcome[] = [];
    let created = 0;
    let skipped = 0;

    try {
      /* ── Phase 1: group ─────────────────────────────────────────────── */
      const plan = await planImport(
        scope,
        mapped.map((r) => ({
          row: r.row,
          mobile: r.mobile,
          reference: r.reference,
        })),
      );

      const byRow = new Map(plan.rows.map((p) => [p.row, p.groupKey]));
      const groups = new Map<string, ImportRow[]>();
      for (const r of mapped) {
        const key = byRow.get(r.row) ?? `x:${r.row}`;
        const list = groups.get(key);
        if (list) list.push(r);
        else groups.set(key, [r]);
      }

      const all: ImportGroup[] = [...groups.entries()].map(([key, rows]) => ({
        key,
        rows,
      }));
      setOrdersTotal(all.length);
      setPhase("write");

      /* ── Phase 2: chunk on GROUP boundaries ─────────────────────────── */
      const chunks: ImportGroup[][] = [];
      let current: ImportGroup[] = [];
      let rowsInChunk = 0;
      for (const g of all) {
        // A group is never split. Overshooting the row budget by one order is
        // free; splitting one order across two requests turns it into two
        // parcels to the same door.
        if (current.length > 0 && rowsInChunk + g.rows.length > CHUNK_ROWS) {
          chunks.push(current);
          current = [];
          rowsInChunk = 0;
        }
        current.push(g);
        rowsInChunk += g.rows.length;
      }
      if (current.length > 0) chunks.push(current);

      // The in-file duplicate check crosses chunk boundaries by carrying the
      // phones already imported, rather than by a server-side session: nothing
      // to expire, nothing lost when Redis blinks, nothing to clean up when
      // this tab is closed halfway through.
      const seenPhones: string[] = [];

      for (const chunk of chunks) {
        const res = await importOrderChunk(scope, chunk, seenPhones);
        created += res.created;
        skipped += res.skipped;
        outcomes.push(...res.outcomes);
        seenPhones.push(...res.importedPhones);
        setOrdersDone((d) => d + chunk.length);
      }

      setPhase("finish");
      outcomes.sort((a, b) => a.row - b.row);
      setResult({ created, skipped, outcomes });
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
      // Whatever landed before the failure is real and must be reportable.
      if (outcomes.length > 0) {
        outcomes.sort((a, b) => a.row - b.row);
        setResult({ created, skipped, outcomes });
      }
    } finally {
      setRunning(false);
    }
  };

  const saveReport = async (): Promise<void> => {
    if (!result) return;
    setDownloading(true);
    try {
      await downloadReport(
        result.outcomes.map((o) => ({
          row: o.row,
          status: o.ok ? "Imported" : "Skipped",
          orderId: o.orderId ?? "",
          clientName: o.clientName,
          phone: o.phone,
          products: o.products,
          reason: o.reason ?? "",
          detail: o.message ?? "",
        })),
      );
    } catch (e) {
      notify.error(
        e instanceof Error ? e.message : "The report could not be built.",
      );
    } finally {
      setDownloading(false);
    }
  };

  /** Back to step 3 with the SCOPE intact — the usual next move. */
  const importAnother = (): void => {
    setResult(null);
    setFile(null);
    setSheet(null);
    setMap({});
    setOrdersDone(0);
    setOrdersTotal(0);
    setStep(2);
  };

  /* ══════════════════════════════════════════════════════════════════════
   * RENDER
   * ══════════════════════════════════════════════════════════════════════ */

  const STEPS: Array<{ label: string; key: MessageKey }> = [
    { key: "intake.step.type", label: t("intake.step.type") },
    { key: "intake.step.market", label: t("intake.step.market") },
    { key: "intake.step.upload", label: t("intake.step.upload") },
    { key: "intake.step.mapping", label: t("intake.step.mapping") },
    { key: "intake.step.confirm", label: t("intake.step.confirm") },
  ];

  const canAdvance =
    (step === 0 && Boolean(type)) ||
    (step === 1 && Boolean(countryId)) ||
    (step === 2 && Boolean(sheet)) ||
    (step === 3 && unmatched.length === 0);

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t("intake.importTitle")}</h1>
        <Link href={base} className="text-sm underline">
          {t("common.cancel")}
        </Link>
      </header>

      <Stepper
        steps={STEPS}
        current={step}
        // Jumping is allowed BACKWARDS only, and only once the file exists —
        // every later step depends on the earlier ones, and a wizard that lets
        // you skip to Confirm without a file is a wizard that crashes there.
        onStepClick={sheet ? (i) => setStep(Math.min(i, step)) : undefined}
      />

      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {step === 0 && (
          <StepType value={type} onPick={(v) => { setType(v); setStep(1); }} />
        )}

        {step === 1 && (
          <StepMarket
            countries={countries}
            value={countryId}
            onPick={setCountryId}
          />
        )}

        {step === 2 && (
          <StepUpload
            file={file}
            sheet={sheet}
            uploadPct={uploadPct}
            reading={reading}
            isDragActive={isDragActive}
            getRootProps={getRootProps}
            getInputProps={getInputProps}
            onTemplate={() => void getTemplate()}
            onReplace={() => {
              setFile(null);
              setSheet(null);
            }}
          />
        )}

        {step === 3 && sheet && (
          <section className="space-y-3">
            <div>
              <h2 className="text-[15px] font-bold">{t("intake.mapTitle")}</h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                {t("intake.mapHint")}
              </p>
            </div>
            {unmatched.length > 0 && (
              <p className="rounded-[var(--radius-md)] border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px] font-semibold text-[#9a6b00] dark:text-warning">
                {t("intake.mapMissing", { n: unmatched.length })}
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

        {step === 4 && sheet && (
          <StepConfirm
            rows={sheet.totalRows}
            type={type}
            countryName={countryName}
            merchants={merchants}
            merchantId={merchantId}
            merchantLabel={merchantLabel}
            onMerchantSearch={searchMerchants}
            onMerchantPick={(id, label) => {
              setMerchantId(id);
              setMerchantLabel(label);
            }}
            needsProfile={needsProfile}
            profiles={profiles}
            feeProfileId={feeProfileId}
            feeProfileName={feeProfileName}
            onProfilePick={setFeeProfileId}
          />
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

        {step < 4 ? (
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
            disabled={running || !merchantId || (needsProfile && !feeProfileId)}
          >
            {running && <Spinner />}
            {t("intake.startImport", { n: (sheet?.totalRows ?? 0).toLocaleString() })}
          </Button>
        )}
      </footer>

      <ProgressOverlay
        open={running}
        title={t("intake.progressTitle")}
        subtitle={t("intake.progressSub")}
        activeKey={phase}
        phases={[
          {
            key: "plan",
            label: t("intake.phase.plan"),
            detail: t("intake.phaseDetail.plan"),
          },
          {
            key: "write",
            label: t("intake.phase.write"),
            detail: t("intake.phaseDetail.write", {
              done: ordersDone.toLocaleString(),
              total: ordersTotal.toLocaleString(),
            }),
          },
          { key: "finish", label: t("intake.phase.finish") },
        ]}
        // Undefined until the plan comes back and we know how many orders there
        // are. An indeterminate bar for those few hundred milliseconds is
        // honest; a 0% one that then jumps is not.
        value={
          phase === "plan"
            ? undefined
            : ordersTotal > 0
              ? ordersDone / ordersTotal
              : 1
        }
        counter={
          ordersTotal > 0
            ? t("intake.phaseDetail.write", {
                done: ordersDone.toLocaleString(),
                total: ordersTotal.toLocaleString(),
              })
            : undefined
        }
      />

      <ImportResultDialog
        open={result !== null}
        created={result?.created ?? 0}
        skipped={result?.skipped ?? 0}
        outcomes={result?.outcomes ?? []}
        downloading={downloading}
        onDownload={() => void saveReport()}
        onImportAnother={importAnother}
        onGoToOrders={() => router.push(base)}
      />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * STEP 1 — TYPE
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * Four big squares, reflowing 1 → 2 → 4 across breakpoints rather than
 * shrinking one fixed layout down. `aspect-square` keeps them square at every
 * column count, and the container is width-capped per breakpoint so a 4-wide
 * row does not stretch into billboards on an ultrawide monitor.
 */
function StepType({
  value,
  onPick,
}: {
  value: OrderType;
  onPick: (t: OrderType) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-6 pb-2 pt-6">
      <div className="text-center">
        <h2 className="text-[17px] font-bold">{t("intake.typeQuestion")}</h2>
        <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
          {t("intake.typeHint")}
        </p>
      </div>
      <div className="grid w-full max-w-sm grid-cols-1 gap-4 sm:max-w-lg sm:grid-cols-2 lg:max-w-4xl lg:grid-cols-4">
        {TYPES.map((option) => {
          const on = option === value;
          return (
            <button
              key={option}
              type="button"
              onClick={() => onPick(option)}
              aria-pressed={on}
              className={`group relative flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border-2 bg-[var(--surface)] p-5 shadow-sm transition-all duration-200 ${
                on
                  ? "border-[var(--accent)] bg-[var(--surface-2)] shadow-[0_10px_28px_rgba(255,182,66,0.22)]"
                  : "border-[var(--border)] hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-md"
              }`}
            >
              {on && (
                <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-[var(--accent)] text-primary-950">
                  <svg width="11" height="11" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z" />
                  </svg>
                </span>
              )}
              <span
                className={`grid h-16 w-16 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${
                  on ? "bg-[var(--surface)]" : "bg-[var(--surface-2)]"
                }`}
              >
                <TypeGlyph type={option} />
              </span>
              <span className="text-center text-sm font-semibold leading-tight">
                {TYPE_LABEL[option]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** One line-art glyph per type. Inline SVG — four icons is not a dependency. */
function TypeGlyph({ type }: { type: OrderType }) {
  const common = {
    width: 30,
    height: 30,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: "text-[var(--brand)]",
  };
  switch (type) {
    case "drop_shipping":
      return (
        <svg {...common}>
          <path d="M3 7h13v10H3zM16 10h3l2 3v4h-5" />
          <circle cx="7" cy="19" r="1.6" />
          <circle cx="18" cy="19" r="1.6" />
        </svg>
      );
    case "call_center":
      return (
        <svg {...common}>
          <path d="M4 12a8 8 0 0 1 16 0" />
          <path d="M4 12v4a2 2 0 0 0 2 2h1v-6H6a2 2 0 0 0-2 2ZM20 12v4a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2Z" />
        </svg>
      );
    case "logistic":
      return (
        <svg {...common}>
          <path d="M3 6h11v9H3zM14 9h4l3 3v3h-7" />
          <circle cx="7" cy="18" r="1.6" />
          <circle cx="17" cy="18" r="1.6" />
          <path d="M3 3h6" />
        </svg>
      );
    case "full_operation":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
        </svg>
      );
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 * STEP 2 — MARKET
 * ══════════════════════════════════════════════════════════════════════════ */

function StepMarket({
  countries,
  value,
  onPick,
}: {
  countries: DialCode[];
  value: string;
  onPick: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-6 pb-2 pt-6">
      <div className="text-center">
        <h2 className="text-[17px] font-bold">{t("intake.marketQuestion")}</h2>
        <p className="mx-auto mt-1 max-w-md text-[12.5px] text-[var(--text-muted)]">
          {t("intake.marketHint")}
        </p>
      </div>
      {/* A card per country rather than a select: there are nine, the flag is
          the fastest possible recognition cue, and the default (Saudi Arabia)
          is visible as CHOSEN rather than hidden inside a closed dropdown. */}
      <div className="grid w-full max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {countries.map((c) => {
          const on = String(c.countryId) === value;
          return (
            <button
              key={c.countryId}
              type="button"
              onClick={() => onPick(String(c.countryId))}
              aria-pressed={on}
              className={`flex items-center gap-2.5 rounded-[var(--radius-lg)] border-2 px-3 py-3 text-start transition-all ${
                on
                  ? "border-[var(--accent)] bg-[var(--surface-2)] shadow-[0_6px_18px_rgba(255,182,66,0.18)]"
                  : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]"
              }`}
            >
              {c.flagSvg && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={c.flagSvg}
                  alt=""
                  width={26}
                  height={19}
                  className="shrink-0 rounded-[3px]"
                />
              )}
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold">
                  {c.nameEn}
                </span>
                <span className="block text-[11px] tabular-nums text-[var(--text-muted)]">
                  +{c.phoneCode}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * STEP 3 — UPLOAD
 * ══════════════════════════════════════════════════════════════════════════ */

function StepUpload({
  file,
  sheet,
  uploadPct,
  reading,
  isDragActive,
  getRootProps,
  getInputProps,
  onTemplate,
  onReplace,
}: {
  file: File | null;
  sheet: ParsedSheet | null;
  uploadPct: number | null;
  reading: boolean;
  isDragActive: boolean;
  getRootProps: () => Record<string, unknown>;
  getInputProps: () => Record<string, unknown>;
  onTemplate: () => void;
  onReplace: () => void;
}) {
  const { t } = useI18n();
  const busy = uploadPct !== null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 pb-2 pt-6">
      <div className="text-center">
        <h2 className="text-[17px] font-bold">{t("intake.uploadTitle")}</h2>
        <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
          {t("intake.uploadHint")}
        </p>
      </div>

      {sheet && file ? (
        <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-success/30 bg-success/10 p-3.5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-md)] bg-success/20 text-success">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m4 12 5 5L20 6" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold">{file.name}</p>
            <p className="text-[12px] text-[var(--text-muted)]">
              {t("intake.fileReady", {
                rows: sheet.totalRows.toLocaleString(),
                cols: sheet.headers.length,
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={onReplace}
            className="shrink-0 rounded-[var(--radius-sm)] px-2 py-1 text-[12px] font-semibold text-[var(--brand)] hover:underline"
          >
            {t("intake.replaceFile")}
          </button>
        </div>
      ) : busy ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="mb-2 text-[13px] font-semibold">
            {reading ? t("intake.reading") : t("intake.uploading")}
            {file ? ` — ${file.name}` : ""}
          </p>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
            {reading ? (
              // The bytes are up; the server is parsing. Nothing on the wire
              // can report that half, so the bar says "working" instead of
              // inventing a number.
              <div className="cs-progress-sweep h-full w-1/3 rounded-full bg-[var(--brand)]" />
            ) : (
              <div
                className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-200"
                style={{ width: `${(uploadPct ?? 0) * 100}%` }}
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
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--text-muted)]">
            <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
          </svg>
          <p className="text-sm font-semibold">
            {isDragActive ? t("intake.dropHere") : t("intake.chooseFile")}
          </p>
          <p className="text-[11.5px] text-[var(--text-muted)]">
            .xlsx · .csv
          </p>
        </div>
      )}

      <div className="flex justify-center">
        <Button type="button" variant="outline" size="sm" onClick={onTemplate}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />
          </svg>
          {t("intake.getTemplate")}
        </Button>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * STEP 5 — CONFIRM
 * ══════════════════════════════════════════════════════════════════════════ */

function StepConfirm({
  rows,
  type,
  countryName,
  merchants,
  merchantId,
  merchantLabel,
  onMerchantSearch,
  onMerchantPick,
  needsProfile,
  profiles,
  feeProfileId,
  feeProfileName,
  onProfilePick,
}: {
  rows: number;
  type: OrderType;
  countryName: string;
  merchants: Array<{ id: string; label: string }>;
  merchantId: string;
  merchantLabel: string;
  onMerchantSearch: (q: string) => void;
  onMerchantPick: (id: string, label: string) => void;
  needsProfile: boolean;
  profiles: FeeProfileOption[];
  feeProfileId: string;
  feeProfileName: string;
  onProfilePick: (id: string) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="space-y-8 pb-2 pt-6">
      <div>
        <h2 className="text-[17px] font-bold">{t("intake.confirmTitle")}</h2>
        <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
          {t("intake.confirmHint")}
        </p>
      </div>

      {/* The MERCHANT is asked for here and not on step 1 deliberately: it is
          the single most consequential field on the wizard (a wrong pick writes
          every order against the wrong account) and it belongs on the screen
          the operator reads before committing, not four screens earlier. */}
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <Field label={t("field.merchant")} required>
          <Select
            placeholder={t("intake.pickMerchant")}
            onInputChange={(q, meta) => {
              if (meta.action === "input-change") onMerchantSearch(q);
            }}
            value={
              merchantId ? { value: merchantId, label: merchantLabel } : null
            }
            onChange={(o) => onMerchantPick(o?.value ?? "", o?.label ?? "")}
            options={merchants.map((m) => ({ value: m.id, label: m.label }))}
          />
        </Field>

        {(needsProfile || profiles.length > 0) && (
          <Field label={t("field.feeProfile")} required={needsProfile}>
            <Select
              isClearable={!needsProfile}
              placeholder={t("intake.pickProfile")}
              noOptionsMessage={() => t("intake.noProfiles")}
              value={
                profiles
                  .map((p) => ({ value: String(p.id), label: p.name }))
                  .find((o) => o.value === feeProfileId) ?? null
              }
              onChange={(o) => onProfilePick(o?.value ?? "")}
              options={profiles.map((p) => ({
                value: String(p.id),
                label: p.isPublic ? p.name : `${p.name} (private)`,
              }))}
            />
          </Field>
        )}
      </div>

      {/* Two per row, no boxes — the row divider is the only chrome. */}
      <dl className="grid gap-x-8 sm:grid-cols-2">
        <Stat label={t("intake.summaryRows")} value={rows.toLocaleString()} />
        <Stat label={t("intake.summaryType")} value={TYPE_LABEL[type]} />
        <Stat label={t("intake.summaryMarket")} value={countryName} />
        <Stat
          label={t("intake.summaryMerchant")}
          value={merchantLabel || "—"}
        />
        {needsProfile && (
          <Stat label={t("intake.summaryProfile")} value={feeProfileName} />
        )}
      </dl>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border)] py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
        {label}
      </dt>
      <dd className="truncate text-[15px] font-bold text-[var(--text-heading)]">
        {value}
      </dd>
    </div>
  );
}
