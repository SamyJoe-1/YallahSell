"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n-core";
import { useMarketing } from "@/lib/marketing/content-context";
import {
  UsersIcon,
  WarehouseStatIcon,
  BoxIcon,
  HeadsetChipIcon,
} from "@/components/marketing/icons";

/** Shared run length, so every counter starts and lands on the same frame. */
const COUNT_MS = 1600;

const ICONS = [UsersIcon, WarehouseStatIcon, BoxIcon, HeadsetChipIcon];

/**
 * Proof band. Values count up from zero when the band scrolls into view, all
 * driven by one rAF loop so they finish together regardless of how far apart
 * the targets are.
 *
 * The loop writes `textContent` directly rather than going through state: at
 * 60fps this would otherwise re-render the section ~96 times per run. Values
 * that aren't numeric ("24/7") are left alone.
 */
export function StatsBand() {
  const { locale } = useI18n();
  const s = useMarketing().stats;
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const cells = Array.from(
      root.querySelectorAll<HTMLElement>("[data-count-to]"),
    ).map((el) => ({
      el,
      prefix: el.dataset.prefix ?? "",
      suffix: el.dataset.suffix ?? "",
      target: Number(el.dataset.countTo),
      grouped: el.dataset.grouped === "true",
    }));
    if (cells.length === 0) return;

    const paint = (progress: number) => {
      for (const c of cells) {
        const value = Math.round(c.target * progress);
        c.el.textContent =
          c.prefix +
          (c.grouped ? value.toLocaleString("en-US") : String(value)) +
          c.suffix;
      }
    };

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof IntersectionObserver === "undefined") {
      paint(1);
      return;
    }

    let raf = 0;
    let start = 0;
    const step = (now: number) => {
      if (!start) start = now;
      const t = Math.min((now - start) / COUNT_MS, 1);
      paint(1 - Math.pow(1 - t, 3)); // easeOutCubic
      if (t < 1) raf = requestAnimationFrame(step);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        raf = requestAnimationFrame(step);
      },
      { threshold: 0.3 },
    );
    io.observe(root);

    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
    // Re-arm when the locale swaps the rendered values.
  }, [locale]);

  return (
    <section aria-label={s.title} className="mk-section pt-0">
      <div className="mk-container" ref={rootRef}>
        <h2 className="sr-only">{s.title}</h2>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {s.items.map((item, i) => {
            const Icon = ICONS[i] ?? UsersIcon;
            const parts = splitValue(item.value);
            return (
              <li key={item.label} className="mk-stat-tile">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                  <Icon className="h-4.5 w-4.5" />
                </span>
                {/* The animating node is hidden from assistive tech; the final
                    value is announced once from the visually-hidden sibling. */}
                <p
                  className="mk-stat-value"
                  aria-hidden
                  {...(parts && {
                    "data-count-to": parts.target,
                    "data-prefix": parts.prefix,
                    "data-suffix": parts.suffix,
                    "data-grouped": String(parts.grouped),
                  })}
                >
                  {item.value}
                </p>
                <span className="sr-only">{item.value}</span>
                <p className="text-center text-xs font-semibold text-[var(--text-body)] sm:text-sm">
                  {item.label}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/**
 * Splits "+1,800" into prefix / number / suffix so only the number animates
 * and the author's formatting survives. Returns null for values with no single
 * countable number ("24/7"), which then render as written.
 */
function splitValue(
  raw: string,
): { prefix: string; suffix: string; target: number; grouped: boolean } | null {
  const match = raw.match(/^(\D*)([\d,]+)(\D*)$/);
  if (!match) return null;
  const [, prefix, digits, suffix] = match;
  const target = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(target)) return null;
  return { prefix, suffix, target, grouped: digits.includes(",") };
}
