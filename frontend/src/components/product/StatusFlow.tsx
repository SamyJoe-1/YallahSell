"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * THE WHOLE APPROVAL PIPELINE, drawn, with the product's current spot lit.
 *
 * The old screen showed one line of text ("Call Center Approval") and left the
 * reader to know from memory that there are three gates, that each one has its
 * own rejection, and which of them had already passed. This draws all of it:
 * the three gates in pipeline order, the marketplace at the end, and — per gate
 * — whether it is passed, pending on you, rejected, or not reached yet.
 *
 * PURE PRESENTATION. It takes the status string the SERVER returned and renders
 * it; it never decides a transition and never asks what the user may do. The
 * moves stay `StatusPanel`'s job, which renders exactly what the API allowed.
 *
 * The stage table below mirrors `backend/src/catalog/product-status.ts`. It is
 * duplicated rather than fetched because it is a DRAWING of the workflow, not a
 * rule: an unknown status degrades to "everything upcoming" instead of throwing,
 * and a real rule change ships a new gate in both files anyway.
 */

type Phase = "done" | "current" | "rejected" | "upcoming";

interface Gate {
  key: string;
  label: string;
  /** The status this gate reviews. */
  pending: string;
  /** The status this gate issues when it refuses. */
  rejected: string;
  who: string;
}

const GATES: readonly Gate[] = [
  {
    key: "moderator",
    label: "Moderator",
    pending: "moderator_approval",
    rejected: "rejected_moderator",
    who: "Content check — titles, media, category",
  },
  {
    key: "callcenter",
    label: "Call Center",
    pending: "callcenter_approval",
    rejected: "rejected_callcenter",
    who: "Sellability check — can the floor sell it",
  },
  {
    key: "admin",
    label: "Admin",
    pending: "admin_approval",
    rejected: "rejected_admin",
    who: "Final sign-off before the marketplace",
  },
] as const;

const LIVE = "accepted_admin";

/** Where each status sits in the pipeline, 0-based. `-1` = unknown. */
function gateIndexOf(status: string): number {
  if (status === LIVE) return GATES.length; // past the last gate
  return GATES.findIndex((g) => g.pending === status || g.rejected === status);
}

export function StatusFlow({ status }: { status: string | null }) {
  const at = status ? gateIndexOf(status) : -1;
  const live = status === LIVE;

  return (
    <ol className="flex flex-col gap-2 md:flex-row md:items-stretch md:gap-0">
      {GATES.map((gate, i) => {
        const phase: Phase =
          at < 0 || i > at
            ? "upcoming"
            : i < at
              ? "done"
              : status === gate.rejected
                ? "rejected"
                : "current";
        return (
          <React.Fragment key={gate.key}>
            <Node
              index={i + 1}
              title={gate.label}
              caption={
                phase === "rejected"
                  ? "Rejected here — fix it, then reopen for review"
                  : phase === "current"
                    ? "Waiting for this gate's review"
                    : phase === "done"
                      ? "Approved"
                      : gate.who
              }
              phase={phase}
            />
            <Connector done={i < at} />
          </React.Fragment>
        );
      })}

      <Node
        index={null}
        title="Live"
        caption={live ? "Public on the marketplace" : "Not on the marketplace yet"}
        phase={live ? "current" : "upcoming"}
      />
    </ol>
  );
}

function Connector({ done }: { done: boolean }) {
  return (
    <li
      aria-hidden
      className={cn(
        "shrink-0 self-center",
        // A vertical tick between stacked cards on mobile, a horizontal rule
        // between them on a wide screen.
        "ms-5 h-3 w-0.5 md:ms-0 md:h-0.5 md:w-4 lg:w-6",
        done ? "bg-success" : "bg-[var(--border)]",
      )}
    />
  );
}

function Node({
  index,
  title,
  caption,
  phase,
}: {
  index: number | null;
  title: string;
  caption: string;
  phase: Phase;
}) {
  const active = phase === "current" || phase === "rejected";
  return (
    <li
      aria-current={active ? "step" : undefined}
      className={cn(
        "flex-1 rounded-[var(--radius-md)] border p-3 transition",
        phase === "current" &&
          "border-[var(--brand)] bg-[var(--brand)]/5 ring-2 ring-[var(--brand)]/30",
        phase === "rejected" && "border-danger bg-danger/5 ring-2 ring-danger/25",
        phase === "done" && "border-success/40 bg-success/5",
        phase === "upcoming" &&
          "border-dashed border-[var(--border)] bg-[var(--surface-muted)]/30 opacity-70",
      )}
    >
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold",
            phase === "done" && "bg-success text-white",
            phase === "current" && "bg-[var(--brand)] text-white",
            phase === "rejected" && "bg-danger text-white",
            phase === "upcoming" &&
              "border border-[var(--border)] text-[var(--text-muted)]",
          )}
        >
          {phase === "done" ? "✓" : phase === "rejected" ? "✕" : (index ?? "★")}
        </span>
        <span
          className={cn(
            "text-sm font-semibold",
            active ? "text-[var(--text-strong)]" : "text-[var(--text-heading)]",
          )}
        >
          {title}
        </span>
        {active && (
          <span
            className={cn(
              "ms-auto rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white",
              phase === "rejected" ? "bg-danger" : "bg-[var(--brand)]",
            )}
          >
            You are here
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] leading-snug text-[var(--text-body)]">
        {caption}
      </p>
    </li>
  );
}
