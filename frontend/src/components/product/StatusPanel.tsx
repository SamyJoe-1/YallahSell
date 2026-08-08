"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { controlClass } from "@/components/form/Field";
import {
  required,
  reportValidation,
  validateValues,
  type FormSchema,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { StatusFlow } from "./StatusFlow";
import {
  fetchProductStatus,
  transitionProduct,
  type ProductStatus,
} from "@/lib/api/products";

interface StatusValues extends Record<string, unknown> {
  note: string;
}

const STATUS_SCHEMA: FormSchema<StatusValues> = {
  note: { label: "Rejection reason", rules: [required()] },
};

/**
 * Where the product sits in the approval workflow, and the moves THIS user may
 * make on it.
 *
 * The buttons are whatever the server returned — never a list this component
 * decides. Which gate a product sits at determines which permission a move
 * needs, so a client-side guess is either a button that fails on click or a
 * hidden action the user actually holds.
 *
 * Status is deliberately NOT part of the save. Editing a product's fields and
 * approving it are different acts with different permissions, and a form that
 * did both would let "fix a typo" carry a publish.
 */
export function StatusPanel({
  productId,
  onMoved,
  flow = false,
}: {
  productId: number;
  onMoved?: () => void;
  /**
   * Draw the whole pipeline instead of the one-line label. On for the dedicated
   * Status page, off inside the edit form — there, status is context beside the
   * fields, and a four-node rail above a form is noise.
   */
  flow?: boolean;
}) {
  const [state, setState] = React.useState<ProductStatus | null>(null);
  const [note, setNote] = React.useState("");
  const [pending, setPending] = React.useState<string | null>(null);
  /** LOAD failure only — a panel with no status has nothing to render. */
  const [loadError, setLoadError] = React.useState<string | null>(null);
  /** Set when a rejection was attempted with no reason typed. */
  const [noteInvalid, setNoteInvalid] = React.useState(false);

  const load = React.useCallback(() => {
    fetchProductStatus(productId)
      .then(setState)
      .catch((e: unknown) =>
        setLoadError(friendlyMessage(e).message),
      );
  }, [productId]);

  React.useEffect(load, [load]);

  const move = async (to: string, kind: string): Promise<void> => {
    // A rejection without a reason leaves whoever has to fix the product with
    // nothing to act on, so it is validated like any other required field —
    // message, red outline and focus — rather than only disabling the button.
    if (kind === "reject") {
      const found = validateValues(STATUS_SCHEMA, { note });
      setNoteInvalid(found.length > 0);
      if (!reportValidation(found)) return;
    }

    setPending(to);
    try {
      await transitionProduct(productId, to, note.trim() || undefined);
      setNote("");
      setNoteInvalid(false);
      notify.success("Status updated");
      load();
      onMoved?.();
    } catch (e) {
      // A refusal here is usually "someone else moved it first" — the server
      // makes the transition conditional on the status it was computed against.
      const { message, reference } = friendlyMessage(e);
      notify.error(message, {
        title: "That move was refused",
        reference: reference ?? undefined,
      });
    } finally {
      setPending(null);
    }
  };

  const needsNote = state?.transitions.some((t) => t.kind === "reject") ?? false;

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
      {flow ? (
        <>
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Approval workflow
          </p>
          <StatusFlow status={state?.status ?? null} />
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
              Approval
            </p>
            <p className="text-sm font-semibold">{state?.label ?? "…"}</p>
          </div>
          {state?.status === "accepted_admin" && (
            <span className="rounded-full bg-success px-2.5 py-1 text-xs font-semibold text-white">
              Live on the marketplace
            </span>
          )}
        </div>
      )}

      {state && state.transitions.length === 0 && (
        <p className="mt-3 text-xs text-[var(--text-body)]">
          You hold no gate that can move this product from here.
        </p>
      )}

      {needsNote && (
        <div data-field="note">
          <textarea
            className={controlClass(noteInvalid, "mt-3 h-auto resize-y py-2")}
            rows={2}
            value={note}
            aria-label="Rejection reason"
            aria-invalid={noteInvalid ? true : undefined}
            placeholder="Reason — required on a rejection, so whoever fixes the product knows what was wrong."
            onChange={(e) => {
              setNote(e.target.value);
              setNoteInvalid(false);
            }}
          />
        </div>
      )}

      {state && state.transitions.length > 0 && (
        <div className="mt-3 inline-flex flex-wrap items-stretch overflow-hidden rounded-[var(--radius-md)] shadow-[var(--shadow-xs)] ring-1 ring-black/10 dark:ring-white/10">
          {state.transitions.map((t) => (
            <button
              key={t.to}
              type="button"
              disabled={pending !== null}
              onClick={() => void move(t.to, t.kind)}
              className={cn(
                "h-9 border-e border-black/15 px-3 text-xs font-semibold text-white transition-[filter] last:border-e-0 dark:border-white/15",
                "disabled:cursor-not-allowed disabled:opacity-45",
                t.kind === "approve"
                  ? "bg-success hover:brightness-110"
                  : t.kind === "reject"
                    ? "bg-danger hover:brightness-110"
                    : "bg-neutral-500 hover:bg-neutral-400",
              )}
            >
              {pending === t.to ? "…" : t.label}
            </button>
          ))}
        </div>
      )}

      {loadError && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {loadError}
        </p>
      )}

      <Button size="sm" variant="ghost" className="mt-2" onClick={load}>
        Refresh
      </Button>
    </section>
  );
}
