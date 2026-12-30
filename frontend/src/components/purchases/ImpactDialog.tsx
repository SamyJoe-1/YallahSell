"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { PurchaseTotalsChoice } from "@/lib/api/purchases";
import { Icon } from "@/components/shell/icons";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

interface Choice {
  label: string;
  /** What happens then, in one short line. */
  text: string;
}
export interface Impact {
  title: string;
  /** The question, in one line. */
  question?: string;
  /** The red button: the money follows. */
  update: Choice;
  /** The other button: the money stays. Left out when there is no such choice. */
  keep?: Choice;
  /** Anything else that happens either way. */
  notes?: string[];
}

/**
 * The warning before a change that touches the money of an order. `ask` opens it
 * and answers the choice, or `null` when it was cancelled.
 */
export function useImpact(): { ask: (impact: Impact) => Promise<PurchaseTotalsChoice | null>; element: React.ReactElement | null } {
  const [asked, setAsked] = React.useState<{ impact: Impact; answer: (c: PurchaseTotalsChoice | null) => void } | null>(null);
  const ask = React.useCallback(
    (impact: Impact) =>
      new Promise<PurchaseTotalsChoice | null>((resolve) => {
        setAsked({
          impact,
          answer: (c) => {
            setAsked(null);
            resolve(c);
          },
        });
      }),
    [],
  );
  return { ask, element: asked && <ImpactDialog impact={asked.impact} onAnswer={asked.answer} /> };
}

function ImpactDialog({ impact: { title, question, update, keep, notes }, onAnswer }: { impact: Impact; onAnswer: (c: PurchaseTotalsChoice | null) => void }) {
  const { t } = useI18n();

  // It opens over other pop-ups: Escape closes this one alone.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onAnswer(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onAnswer]);

  const row = (c: Choice, danger: boolean): React.ReactElement => (
    <li className={cn("rounded-[var(--radius-md)] border px-3.5 py-2.5", danger ? "border-danger/40 bg-danger/10" : "border-[var(--border)] bg-[var(--surface-muted)]")}>
      <b className={cn("block text-sm", danger && "text-danger")}>{c.label}</b>
      <span className="block text-sm text-[var(--text-body)]">{c.text}</span>
    </li>
  );
  return (
    <Modal
      open
      centered
      tone="danger"
      size="md"
      onClose={() => onAnswer(null)}
      title={
        <span className="flex items-center gap-2 text-base">
          <Icon name="alertTriangle" size={20} />
          {title}
        </span>
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="outline" data-autofocus onClick={() => onAnswer(null)}>
            {t("common.cancel")}
          </Button>
          <span className="flex flex-wrap gap-2">
            {keep && (
              <Button type="button" variant="secondary" onClick={() => onAnswer("keep")}>
                {keep.label}
              </Button>
            )}
            <Button type="button" variant="danger" onClick={() => onAnswer("update")}>
              {update.label}
            </Button>
          </span>
        </div>
      }
    >
      {question && <p className="mb-3 text-base font-semibold">{question}</p>}
      <ul className="flex flex-col gap-2">
        {row(update, true)}
        {keep && row(keep, false)}
      </ul>
      {notes && notes.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-sm font-medium text-[var(--text-body)]">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
