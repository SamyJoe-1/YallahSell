"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { parseSheet, type ParsedSheet } from "@/lib/api/order-intake";
import {
  importClientsChunk,
  type ImportClientRow,
  type ImportClientRowResult,
} from "@/lib/api/clients";

type FieldKey = "name" | "phone" | "country" | "city" | "area" | "address" | "note";
const FIELDS: Array<{ key: FieldKey; required: boolean; aliases: string[] }> = [
  { key: "name", required: true, aliases: ["name", "client", "client name", "customer", "full name", "الاسم", "العميل"] },
  { key: "phone", required: true, aliases: ["phone", "mobile", "tel", "phone number", "whatsapp", "الهاتف", "الجوال", "رقم"] },
  { key: "country", required: true, aliases: ["country", "الدولة", "البلد"] },
  { key: "city", required: false, aliases: ["city", "المدينة"] },
  { key: "area", required: false, aliases: ["area", "district", "المنطقة", "الحي"] },
  { key: "address", required: false, aliases: ["address", "العنوان"] },
  { key: "note", required: false, aliases: ["note", "notes", "comment", "ملاحظة", "ملاحظات"] },
];
const CHUNK = 500;
const BLANK: Record<FieldKey, number | null> = {
  name: null,
  phone: null,
  country: null,
  city: null,
  area: null,
  address: null,
  note: null,
};

type Opt = { value: string; label: string };

/**
 * Import clients — upload, match columns, import in chunks of 500, result.
 * Name, phone and country are required; city, area, address and note are not.
 * A phone that already exists (in the database or earlier in the file) is
 * SKIPPED as "duplicated", never updated. Each chunk is its own transaction, so
 * a failure in row 900 never undoes the 800 before it.
 */
export function ClientImportWizard() {
  const { t } = useI18n();
  const [sheet, setSheet] = React.useState<ParsedSheet | null>(null);
  const [map, setMap] = React.useState<Record<FieldKey, number | null>>(BLANK);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [results, setResults] = React.useState<ImportClientRowResult[] | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const onFile = (file: File): void => {
    setBusy(true);
    setResults(null);
    parseSheet(file, undefined, { path: "/clients/import/parse" })
      .then((s) => {
        setSheet(s);
        const next = { ...BLANK };
        for (const f of FIELDS) {
          const i = s.headers.findIndex((h) => f.aliases.includes(h.trim().toLowerCase()));
          next[f.key] = i >= 0 ? i : null;
        }
        setMap(next);
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  const ready = FIELDS.every((f) => !f.required || map[f.key] != null);
  const headerOpts: Opt[] = (sheet?.headers ?? []).map((h, i) => ({
    value: String(i),
    label: h || `#${i + 1}`,
  }));

  const run = async (): Promise<void> => {
    if (!sheet || !ready) return;
    setBusy(true);
    setProgress(0);
    const cell = (cells: string[], k: FieldKey): string => {
      const i = map[k];
      return i == null ? "" : (cells[i] ?? "").trim();
    };
    const rows: ImportClientRow[] = sheet.rows.map((r) => ({
      row: r.sheetRow,
      name: cell(r.cells, "name"),
      phone: cell(r.cells, "phone"),
      country: cell(r.cells, "country"),
      city: cell(r.cells, "city") || undefined,
      area: cell(r.cells, "area") || undefined,
      address: cell(r.cells, "address") || undefined,
      note: cell(r.cells, "note") || undefined,
    }));
    const all: ImportClientRowResult[] = [];
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const res = await importClientsChunk(rows.slice(i, i + CHUNK));
        all.push(...res.rows);
        setProgress(Math.min(1, (i + CHUNK) / rows.length));
      }
    } catch (e) {
      notify.error((e as Error).message);
    }
    setResults(all);
    setBusy(false);
  };

  const count = (s: string): number => (results ?? []).filter((r) => r.status === s).length;

  if (results) {
    const notable = results.filter((r) => r.status !== "created");
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-xl font-semibold">{t("clients.imp.title")}</h1>
        <p className="text-sm">
          {t("clients.imp.result", {
            created: count("created"),
            skipped: count("skipped"),
            failed: count("failed"),
          })}
        </p>
        {notable.length > 0 && (
          <div className="max-h-[50vh] overflow-auto rounded-[var(--radius-md)] border border-[var(--border)]">
            <table className="w-full text-sm">
              <tbody>
                {notable.map((r) => (
                  <tr key={r.row} className="border-b border-[var(--border)] last:border-0">
                    <td className="px-3 py-1.5 tabular-nums text-[var(--text-muted)]">#{r.row}</td>
                    <td className="px-3 py-1.5">
                      <Pill tone={r.status === "skipped" ? "warning" : "danger"}>
                        {r.reason === "duplicated" ? t("clients.imp.duplicated") : (r.reason ?? r.status)}
                      </Pill>
                    </td>
                    <td className="px-3 py-1.5 text-[var(--text-body)]">{r.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Button
          onClick={() => {
            setResults(null);
            setSheet(null);
          }}
        >
          {t("clients.imp.again")}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-semibold">{t("clients.imp.title")}</h1>
      <p className="text-sm text-[var(--text-body)]">{t("clients.imp.hint")}</p>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xlsm,.csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
      <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
        {t("clients.imp.pick")}
      </Button>

      {sheet && (
        <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border)] p-3">
          <h2 className="text-sm font-semibold">{t("clients.imp.map")}</h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <label className="mb-1 block text-xs font-medium">
                  {t(`clients.f.${f.key}` as const)}
                  {f.required && <span className="text-danger"> *</span>}
                </label>
                <Select
                  isClearable
                  placeholder={t("clients.imp.skip")}
                  value={headerOpts.find((o) => o.value === String(map[f.key])) ?? null}
                  onChange={(o) =>
                    setMap((m) => ({ ...m, [f.key]: o ? Number((o as Opt).value) : null }))
                  }
                  options={headerOpts}
                />
              </div>
            ))}
          </div>
          <Button onClick={() => void run()} disabled={!ready || busy} loading={busy}>
            {busy && progress > 0
              ? `${Math.round(progress * 100)}%`
              : t("clients.imp.run", { n: sheet.rows.length })}
          </Button>
        </div>
      )}
    </div>
  );
}
