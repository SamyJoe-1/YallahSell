"use client";

import * as React from "react";

/**
 * A row of BUTTONS that behave like checkboxes.
 *
 * Same semantics as a checkbox group — independent on/off per option, any
 * number selected — with the whole chip as the hit target instead of a 16px
 * box. For a small closed set of options that each need one word, that reads as
 * a choice rather than as a form field, and it stays scannable at a glance:
 * what is on is filled, what is off is outlined.
 *
 * ACCESSIBILITY IS NOT TRADED FOR THE LOOK. Each chip is a real `<button>` with
 * `role="checkbox"` and `aria-checked`, so a screen reader announces "checked"
 * / "not checked" and Space toggles exactly as it would on an input. Rendering
 * these as bare `<div>`s with a click handler — which is what a chip group
 * usually turns into — makes them invisible to assistive tech and unreachable
 * by keyboard.
 *
 * Deliberately NO per-option description: the labels are one word each, and a
 * paragraph under every chip turns a two-option choice into a wall of text.
 * When an option genuinely needs explaining, that belongs in the field's own
 * hint, once.
 */
export interface ToggleChipOption<T extends string> {
  value: T;
  label: string;
  /** Tooltip only — never rendered as body text under the chip. */
  title?: string;
}

export function ToggleChips<T extends string>({
  options,
  selected,
  onChange,
  disabled,
  ariaLabel,
}: {
  options: ReadonlyArray<ToggleChipOption<T>>;
  selected: readonly T[];
  /** Called with the FULL next selection, never with a single toggle. */
  onChange: (next: T[]) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const toggle = (v: T): void => {
    onChange(
      selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v],
    );
  };

  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            role="checkbox"
            aria-checked={on}
            title={o.title}
            disabled={disabled}
            onClick={() => toggle(o.value)}
            className={[
              "inline-flex items-center gap-2 rounded-[var(--radius-md)] border px-3.5 py-2",
              "text-sm font-medium transition-colors",
              "disabled:cursor-not-allowed disabled:opacity-60",
              // The CHIP stays on the surface in both states and the green mark
              // carries the answer. Filling the whole chip with a solid colour
              // made "on" and "off" read as the same white pill at a glance —
              // the label went white, the mark went white, and the only
              // difference left was the background, which is exactly the cue
              // that disappears on a dim screen.
              on
                ? "border-success bg-success/10 text-[var(--text-strong)]"
                : "border-[var(--border)] bg-transparent text-[var(--text)] hover:border-[var(--color-primary)] hover:bg-[var(--surface-muted)]",
            ].join(" ")}
          >
            {/*
              A FILLED GREEN DISC WITH A REAL CHECK when on, an empty ring when
              off. Three cues, not one: shape (filled vs hollow), the tick
              itself, and colour — so the state survives greyscale, a
              colour-blind viewer, and a washed-out laptop panel.

              An SVG path rather than the "✓" character: the glyph is drawn by
              whatever font resolves it, and at 10px in a UI stack it renders
              anywhere between a hairline tick and a heavy dingbat. The path is
              the same on every machine.
            */}
            <span
              aria-hidden
              className={[
                "grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full",
                "transition-colors",
                on ? "bg-success text-white" : "border border-[var(--border)]",
              ].join(" ")}
            >
              {on ? (
                <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" aria-hidden>
                  <path
                    d="M3.5 8.5l3 3 6-6.5"
                    stroke="currentColor"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <span className="text-[11px] leading-none text-[var(--text-muted)]">+</span>
              )}
            </span>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** The two sale types, in the order the business thinks about them. */
export const SALE_TYPE_CHIPS: ReadonlyArray<ToggleChipOption<"dropshipping" | "wholesale">> =
  [
    {
      value: "dropshipping",
      label: "Drop-shipping",
      title: "Sold on the marketplace",
    },
    { value: "wholesale", label: "Wholesale", title: "Sold in bulk to merchants" },
  ];

/** `{isDropshipping, isWholesale}` → the chip selection, and back. */
export function saleTypeSelection(
  isDropshipping: boolean,
  isWholesale: boolean,
): Array<"dropshipping" | "wholesale"> {
  const out: Array<"dropshipping" | "wholesale"> = [];
  if (isDropshipping) out.push("dropshipping");
  if (isWholesale) out.push("wholesale");
  return out;
}
