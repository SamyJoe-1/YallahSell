"use client";

import * as React from "react";
import { controlClass } from "@/components/form/Field";
import { useI18n } from "@/lib/i18n";
import type { LandingPixel, PixelPlatform } from "@/lib/api/landing";

/**
 * Step 5 — the seller's own ad-platform ids.
 *
 * ONE table, always rendered — headers included, even at zero rows — with the
 * "add a platform" control as the table's own last row rather than a floating
 * widget above or below it. An empty table with nothing but a picker beside it
 * reads as an unfinished form; a table whose last row is always "add one" reads
 * as what it is regardless of how many rows exist.
 *
 * `SPEC` mirrors `backend/src/landing/landing.pixels.ts` field for field. The
 * server is the authority and re-validates everything; this exists so the
 * seller is told "that is not a Meta Pixel ID" while looking at the box.
 */

interface Spec {
  field: string;
  pattern: RegExp;
  placeholder: string;
  label?: { placeholder: string; pattern: RegExp };
}

export const PIXEL_SPEC: Record<PixelPlatform, Spec> = {
  tiktok: { field: "TikTok Pixel ID", pattern: /^[A-Za-z0-9]{10,32}$/, placeholder: "C4A1B2C3D4E5F6G7H8I9" },
  meta: { field: "Meta Pixel ID", pattern: /^[0-9]{10,20}$/, placeholder: "1234567890123456" },
  google_ads: {
    field: "Google Ads Conversion ID",
    pattern: /^AW-[0-9]{8,14}$/,
    placeholder: "AW-123456789",
    label: { placeholder: "AbC-D_1eFgHi2JkL", pattern: /^[A-Za-z0-9_-]{4,64}$/ },
  },
  ga4: { field: "GA4 Measurement ID", pattern: /^G-[A-Za-z0-9]{6,16}$/, placeholder: "G-XXXXXXXXXX" },
  snapchat: {
    field: "Snapchat Pixel ID",
    pattern: /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
    placeholder: "0a1b2c3d-4e5f-6789-abcd-ef0123456789",
  },
  pinterest: { field: "Pinterest Tag ID", pattern: /^[0-9]{10,20}$/, placeholder: "2612345678901" },
  linkedin: { field: "LinkedIn Insight Tag ID", pattern: /^[0-9]{4,12}$/, placeholder: "1234567" },
};

const PLATFORM_LABEL: Record<PixelPlatform, string> = {
  tiktok: "TikTok Ads",
  meta: "Meta Ads",
  google_ads: "Google Ads",
  ga4: "Google Analytics",
  snapchat: "Snapchat Ads",
  pinterest: "Pinterest Ads",
  linkedin: "LinkedIn Ads",
};

const ORDER: PixelPlatform[] = ["tiktok", "meta", "google_ads", "ga4", "snapchat", "pinterest", "linkedin"];

export function pixelError(p: LandingPixel): string {
  const spec = PIXEL_SPEC[p.platform];
  if (!p.id.trim()) return `${spec.field} is required.`;
  if (!spec.pattern.test(p.id.trim())) return `That does not look like a ${spec.field}.`;
  if (spec.label) {
    const l = (p.label ?? "").trim();
    if (!l) return "Add the conversion label — the part after the “/”.";
    if (!spec.label.pattern.test(l)) return "That does not look like a conversion label.";
  }
  return "";
}

export function PixelEditor({
  value,
  onChange,
}: {
  value: LandingPixel[];
  onChange: (next: LandingPixel[]) => void;
}) {
  const { t } = useI18n();
  const [pick, setPick] = React.useState<PixelPlatform | "">("");
  const used = new Set(value.map((p) => p.platform));
  const available = ORDER.filter((p) => !used.has(p));

  const add = (): void => {
    if (!pick) return;
    onChange([...value, { platform: pick, id: "", label: null }]);
    setPick("");
  };

  const update = (i: number, patch: Partial<LandingPixel>): void => {
    onChange(value.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  };

  return (
    <div className="mt-2 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]">
      <table className="w-full text-sm">
        <thead className="bg-[var(--surface-muted)] text-xs uppercase tracking-wide text-[var(--text-body)]">
          <tr>
            <th className="px-3 py-2 text-start font-semibold">{t("lp.pixels.platform")}</th>
            <th className="px-3 py-2 text-start font-semibold">{t("lp.pixels.id")}</th>
            <th className="w-9" />
          </tr>
        </thead>
        <tbody>
          {value.map((p, i) => {
            const spec = PIXEL_SPEC[p.platform];
            const err = p.id.trim() ? pixelError(p) : "";
            return (
              <tr key={p.platform} className="border-t border-[var(--border)] align-top">
                <td className="px-3 py-2 font-medium">{PLATFORM_LABEL[p.platform]}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-col gap-1.5">
                    <input
                      value={p.id}
                      placeholder={spec.placeholder}
                      maxLength={64}
                      aria-invalid={err ? true : undefined}
                      aria-label={spec.field}
                      onChange={(e) => update(i, { id: e.target.value.trim() })}
                      className={controlClass(Boolean(err))}
                    />
                    {spec.label ? (
                      <input
                        value={p.label ?? ""}
                        placeholder={spec.label.placeholder}
                        maxLength={64}
                        aria-label="Conversion label"
                        onChange={(e) => update(i, { label: e.target.value.trim() })}
                        className={controlClass(false)}
                      />
                    ) : null}
                    {err ? <span className="text-xs text-danger">{err}</span> : null}
                  </div>
                </td>
                <td className="px-2 py-2">
                  <button
                    type="button"
                    aria-label={t("act.remove")}
                    onClick={() => onChange(value.filter((_, j) => j !== i))}
                    className="rounded-md p-1.5 text-[var(--text-body)] hover:bg-danger/10 hover:text-danger"
                  >
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
                      <path d="M5.5 5.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                  </button>
                </td>
              </tr>
            );
          })}

          {/* The add-row — always the table's own last row, never a widget
              floating outside it. Absent once every platform is used. */}
          {available.length ? (
            <tr className="border-t border-[var(--border)] bg-[var(--surface-muted)]/40">
              <td colSpan={2} className="px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={pick}
                    onChange={(e) => setPick(e.target.value as PixelPlatform | "")}
                    aria-label={t("lp.pixels.choose")}
                    className={controlClass(false, "max-w-xs")}
                  >
                    <option value="">{t("lp.pixels.choose")}</option>
                    {available.map((p) => (
                      <option key={p} value={p}>
                        {PLATFORM_LABEL[p]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={add}
                    disabled={!pick}
                    className="rounded-[var(--radius-md)] border border-primary-500 px-3 py-1.5 text-sm font-semibold text-primary-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-primary-300"
                  >
                    {t("lp.pixels.addBtn")}
                  </button>
                </div>
              </td>
              <td />
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
