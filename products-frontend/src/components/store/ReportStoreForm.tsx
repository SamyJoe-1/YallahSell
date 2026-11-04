"use client";

import * as React from "react";
import { graphqlUrl } from "@/lib/site";
import type { StoreCopy } from "@/lib/store.copy";
import { useOrderGuard } from "@/components/security/Turnstile";
import { refusalFrom } from "@/lib/order-guard";

const REASONS = ["phishing", "counterfeit", "scam", "illegal", "other"] as const;

/** 103 — the public abuse report. Bot-checked; the API rate-limits per IP. */
export function ReportStoreForm({
  storeSlug,
  locale,
  copy,
}: {
  storeSlug: string;
  locale: string;
  copy: StoreCopy;
}) {
  const guard = useOrderGuard(locale);
  const [state, setState] = React.useState<"idle" | "sending" | "done">("idle");
  const [failure, setFailure] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state !== "idle") return;
    const data = new FormData(e.currentTarget);
    const get = (k: string) => String(data.get(k) ?? "").trim();
    setState("sending");
    setFailure(null);
    try {
      await guard.run(async (extra) => {
      const res = await fetch(graphqlUrl(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          query: `mutation($input: ReportStoreInput!) { reportStore(input: $input) }`,
          variables: {
            input: {
              storeSlug,
              reason: get("reason"),
              details: get("details").slice(0, 1000) || null,
              contact: get("contact") || null,
              ...extra,
            },
          },
        }),
      });
      const json = (await res.json()) as {
        errors?: Array<{ message: string; extensions?: { details?: { reason?: string } } }>;
      };
      if (json.errors?.length) throw refusalFrom(json.errors[0]);
      });
      setState("done");
    } catch (err) {
      setState("idle");
      setFailure(err instanceof Error && err.message ? err.message : "Error");
    }
  }

  if (state === "done") {
    return (
      <p className="st-co-note" role="status">
        {copy.reportThanks}
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="st-report" style={{ display: "grid", gap: 12 }}>
      <label className="st-field">
        <span>{copy.reportReason}</span>
        <select name="reason" className="st-input" defaultValue="scam" required>
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {copy.reportReasons[r]}
            </option>
          ))}
        </select>
      </label>
      <label className="st-field">
        <span>{copy.reportDetails}</span>
        <textarea name="details" className="st-input" rows={5} maxLength={1000} />
      </label>
      <label className="st-field">
        <span>{copy.reportContact}</span>
        <input name="contact" type="email" className="st-input" maxLength={160} dir="ltr" />
      </label>
      {guard.ui}
      {failure ? (
        <p className="st-err" role="alert">
          {failure}
        </p>
      ) : null}
      <button type="submit" className="st-btn st-btn-dark" disabled={state !== "idle"}>
        {state === "sending" ? copy.reportSending : copy.reportSend}
      </button>
    </form>
  );
}
