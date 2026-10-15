"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { send } from "@/lib/beacon";

/**
 * Ad-block wall. Behaviour as specified:
 *   detected → modal; the reader may close it; if the blocker is STILL on,
 *   it re-opens REOPEN_MS later, and keeps doing so until it's turned off.
 *
 * What it deliberately does NOT do: delay or hide the article. Detection runs
 * after the page is idle, so LCP/INP are untouched, and crawlers (which never
 * run blockers) never see the modal — indexing is unaffected.
 *
 * Detection uses two independent signals, because each alone has false
 * negatives: (1) a bait element with the class names cosmetic filters hide,
 * (2) a no-cors probe of the AdSense library URL that network filters block.
 * Either one tripping = blocked.
 */
const REOPEN_MS = 10_000;

async function detect(): Promise<boolean> {
  const bait = document.createElement("div");
  bait.className = "adsbox ad-banner ad-placement pub_300x250 text-ad textAd sponsor-ad";
  bait.setAttribute("aria-hidden", "true");
  bait.style.cssText = "position:absolute;left:-9999px;top:-9999px;width:300px;height:250px;pointer-events:none;";
  bait.innerHTML = "&nbsp;";
  document.body.appendChild(bait);
  await new Promise((r) => setTimeout(r, 120));
  const cs = getComputedStyle(bait);
  const cosmetic = bait.offsetHeight === 0 || cs.display === "none" || cs.visibility === "hidden";
  bait.remove();
  if (cosmetic) return true;
  try {
    await fetch("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", {
      method: "HEAD",
      mode: "no-cors",
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    return false;
  } catch {
    return true;
  }
}

export function AdblockGate({
  title,
  body,
  closeLabel,
  reloadLabel,
}: {
  title: string;
  body: string;
  closeLabel: string;
  reloadLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const reported = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);

  const check = useCallback(async () => {
    const blocked = await detect();
    if (!blocked) return;
    if (!reported.current) {
      reported.current = true;
      send({ t: "ab" });
    }
    setOpen(true);
  }, []);

  useEffect(() => {
    // Idle + a fixed delay: never competes with LCP or hydration.
    const t0 = setTimeout(() => void check(), 2500);
    return () => {
      clearTimeout(t0);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [check]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => {
    setOpen(false);
    if (timer.current) clearTimeout(timer.current);
    // Re-check, not blindly re-open: if they turned it off, we stay closed.
    timer.current = setTimeout(() => void check(), REOPEN_MS);
  };

  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-labelledby="ab-title"
      className="m-auto w-[min(92vw,440px)] rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-0 text-[var(--ink)] shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm"
    >
      <div className="relative p-7 text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-[var(--brand)]">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
        </div>
        <h2 id="ab-title" className="text-xl font-bold">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{body}</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-semibold text-[var(--brand-ink)] transition hover:opacity-90"
          >
            {reloadLabel}
          </button>
          <button
            type="button"
            onClick={close}
            className="rounded-xl border border-[var(--line)] px-5 py-2.5 text-sm font-medium transition hover:bg-[var(--bg)]"
          >
            {closeLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
