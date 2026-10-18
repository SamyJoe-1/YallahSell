"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { type LegalDocKey } from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";
import { LegalDocContent } from "@/components/marketing/LegalDocView";

/**
 * Scroll-gated consent reader for `/register`.
 *
 * The registration page sits OUTSIDE the marketing `LocaleProvider`, and the
 * auth flow is English-only (see `lib/marketing/routes.ts`), so this pulls
 * `MARKETING.en` directly rather than through `useMarketing()`.
 *
 * The "I have read this" button stays disabled until the reader reaches the end
 * of the document — or until it's clear the whole document already fits without
 * scrolling. The header ✕ is always available: a modal that can't be dismissed
 * is a trap, and gating the dismissal itself would break keyboard users.
 */
export function LegalModal({
  slug,
  open,
  onClose,
}: {
  slug: LegalDocKey | null;
  open: boolean;
  onClose: () => void;
}) {
  const l = MARKETING.en.legal;
  const doc = slug ? l.docs[slug] : null;

  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const [atEnd, setAtEnd] = React.useState(false);

  const check = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Fits without scrolling, or scrolled within 8px of the bottom.
    setAtEnd(el.scrollHeight - el.clientHeight <= 8 || el.scrollTop + el.clientHeight >= el.scrollHeight - 8);
  }, []);

  // Re-evaluate whenever the document changes or the modal (re)opens: layout is
  // only measurable once the panel is mounted and painted.
  React.useEffect(() => {
    if (!open || !doc) return;
    // `check` runs before paint and sets `atEnd` from the real measurement in
    // both directions, so there's no stale-`true` flash on reopen.
    const id = requestAnimationFrame(check);
    return () => cancelAnimationFrame(id);
  }, [open, doc, check]);

  if (!doc) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={doc.title}
      description={doc.intro}
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span
            className="text-xs text-[var(--text-body)]"
            aria-live="polite"
            hidden={atEnd}
          >
            {l.scrollHint}
          </span>
          <Button type="button" onClick={onClose} disabled={!atEnd}>
            {l.acknowledge}
          </Button>
        </div>
      }
    >
      <div
        ref={scrollRef}
        onScroll={check}
        className="max-h-[60vh] overflow-y-auto pe-1"
      >
        <LegalDocContent
          doc={doc}
          labels={{
            effectiveLabel: l.effectiveLabel,
            appliesToLabel: l.appliesToLabel,
            contactLabel: l.contactLabel,
          }}
          animate={false}
        />
      </div>
    </Modal>
  );
}
