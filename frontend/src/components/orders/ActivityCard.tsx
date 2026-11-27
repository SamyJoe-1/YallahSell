"use client";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { Avatar, Card, RelativeTime } from "./ui";
import {
  STATUS_TONE,
  type OrderActivityChange,
  type OrderActivityRow,
  type OrderStatus,
} from "@/lib/api/orders";

/**
 * The order timeline.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * KNOWN VERBS GET A SENTENCE BUILT FROM REAL PILLS. EVERYTHING ELSE GETS CHIPS
 * ═════════════════════════════════════════════════════════════════════════════
 * "Changed status from Pending to Confirmed" as plain words makes the reader
 * parse two status names out of a sentence to know what happened. Two of the
 * verbs this timeline carries — a status move and a logged call — have a small,
 * closed vocabulary (ten statuses, three channels, three results) with a colour
 * already defined for every value ELSEWHERE on this page (`StatusCard`,
 * `CallsCard`). Reusing that exact palette here — not a new one — is what makes
 * "amber pill" mean the same status everywhere the agent looks, and it is
 * cheap: `renderKnown` below returns real JSX built from `t()` and `Pill`, not a
 * template string with colours bolted on after.
 *
 * Every OTHER verb (a line added, the client edited, Reset) falls back to the
 * generic field/before/after chip row that already existed — see `Chip`. That
 * one is intentionally generic, because "client.address changed" covers an
 * open-ended set of fields no fixed sentence could enumerate.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE DIFF IS DECODED SERVER-SIDE
 * ═════════════════════════════════════════════════════════════════════════════
 * `activity_log.diff_json` arrives as a typed `changes` list. This component
 * never parses JSON out of a string — that text is written by mutation code
 * and, for webhook-sourced fields, ultimately by a third party.
 */

/** Verb → rail colour + dot. Unknown actions fall back to neutral, never crash. */
const ACTION_SKIN: Record<string, { rail: string; dot: string }> = {
  "order.status_changed": { rail: "border-s-sky-500", dot: "bg-sky-500" },
  "order.reset": { rail: "border-s-red-600", dot: "bg-red-600" },
  "order.paid": { rail: "border-s-emerald-600", dot: "bg-emerald-600" },
  "order.resettled": { rail: "border-s-amber-600", dot: "bg-amber-600" },
  "order.refunded": { rail: "border-s-rose-600", dot: "bg-rose-600" },
  "order.contacted": { rail: "border-s-cyan-500", dot: "bg-cyan-500" },
  "order.items_changed": { rail: "border-s-violet-500", dot: "bg-violet-500" },
  "order.client_updated": { rail: "border-s-amber-500", dot: "bg-amber-500" },
  "order.final_total_changed": {
    rail: "border-s-emerald-500",
    dot: "bg-emerald-500",
  },
};

const FALLBACK = { rail: "border-s-[var(--border)]", dot: "bg-[var(--text-muted)]" };

/** Same three colours CallsCard uses for a logged result — one palette. */
const RESULT_TONE: Record<string, "success" | "danger" | "warning"> = {
  answered: "success",
  no_answer: "danger",
  sent: "warning",
};

function find(changes: OrderActivityChange[], field: string): OrderActivityChange | undefined {
  return changes.find((c) => c.field === field);
}

/**
 * The bespoke sentence for a verb this component knows the shape of, or NULL
 * to fall through to the generic chip renderer.
 */
function renderKnown(
  row: OrderActivityRow,
  t: ReturnType<typeof useI18n>["t"],
): React.ReactNode | null {
  if (row.action === "order.status_changed") {
    const status = find(row.changes, "status");
    if (!status?.before || !status?.after) return null;
    const before = status.before as OrderStatus;
    const after = status.after as OrderStatus;
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--text)]">
        {t("orders.activityStatusFrom")}
        <Pill tone={STATUS_TONE[before]}>{t(`status.${before}` as MessageKey)}</Pill>
        {t("orders.activityStatusTo")}
        <Pill tone={STATUS_TONE[after]}>{t(`status.${after}` as MessageKey)}</Pill>
      </p>
    );
  }

  if (row.action === "order.contacted") {
    const channel = find(row.changes, "channel")?.after;
    const result = find(row.changes, "result")?.after;
    if (!channel || !result) return null;
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--text)]">
        {t("orders.activityCallMade")}
        <Pill tone="info">{t(`orders.channel.${channel}` as MessageKey)}</Pill>
        {t("orders.activityCallStatus")}
        <Pill tone={RESULT_TONE[result] ?? "neutral"}>
          {t(`orders.result.${result}` as MessageKey)}
        </Pill>
      </p>
    );
  }

  return null;
}

export function ActivityCard({ rows }: { rows: OrderActivityRow[] }) {
  const { t } = useI18n();

  return (
    <Card title={t("orders.activity")} bodyClassName="p-0">
      {rows.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
          {t("orders.noActivity")}
        </p>
      ) : (
        <ul className="max-h-[520px] divide-y divide-[var(--border)] overflow-y-auto">
          {rows.map((row) => {
            const skin = ACTION_SKIN[row.action] ?? FALLBACK;
            const known = renderKnown(row, t);
            // For a known verb, only the fields the sentence did NOT already
            // consume (e.g. a note logged alongside the call) still fall
            // through to the generic chip row below.
            const consumed =
              row.action === "order.status_changed"
                ? ["status"]
                : row.action === "order.contacted"
                  ? ["channel", "result"]
                  : [];
            const remaining = row.changes.filter((c) => !consumed.includes(c.field));

            return (
              <li
                key={row.id}
                className={cn(
                  "flex gap-3 border-s-4 px-4 py-3 transition-colors hover:bg-[var(--surface-muted)]/60",
                  skin.rail,
                )}
              >
                <Avatar name={row.actorLabel} size={34} />

                <div className="min-w-0 flex-1">
                  {known ?? (
                    <p className="text-sm text-[var(--text)]">
                      {row.summary ?? row.action}
                    </p>
                  )}

                  {remaining.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {remaining.map((c) => (
                        <span
                          key={c.field}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px]"
                        >
                          <span className="font-semibold text-[var(--text-muted)]">
                            {c.field}
                          </span>
                          <Chip tone="before">{c.before ?? "—"}</Chip>
                          <svg
                            viewBox="0 0 24 24"
                            className="h-3 w-3 text-[var(--text-muted)] rtl:rotate-180"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M5 12h14m-5-5 5 5-5 5"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <Chip tone="after">{c.after ?? "—"}</Chip>
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
                    <span className="flex items-center gap-1">
                      <span
                        aria-hidden="true"
                        className={cn("h-1.5 w-1.5 rounded-full", skin.dot)}
                      />
                      {row.actorLabel ?? t("orders.systemActor")}
                    </span>
                    <span>
                      <RelativeTime value={row.occurredAt} />
                    </span>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/**
 * One side of a change. The "before" is tinted red and the "after" green; the
 * old value is shown plainly, never struck through.
 */
function Chip({
  tone,
  children,
}: {
  tone: "before" | "after";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "max-w-[220px] truncate rounded-full px-1.5 py-0.5 font-medium",
        tone === "before"
          ? "bg-danger/15 text-danger"
          : "bg-success/15 text-success",
      )}
      title={typeof children === "string" ? children : undefined}
    >
      {children}
    </span>
  );
}
