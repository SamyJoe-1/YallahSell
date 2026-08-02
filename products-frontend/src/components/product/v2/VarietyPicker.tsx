"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { VarietyGroup, VarietyValue } from "@/lib/catalog";
import { isReachable, type VariantIndex } from "@/lib/variants";
import { Row } from "./Sheet";

/**
 * Variety picker — one sheet row per axis.
 *
 * v1 stacked each group as a fieldset with its own legend row: label on the
 * left, the selected value's name on the right, then the values below. Three
 * lines per axis. Here the group label lives in the sheet's gutter like every
 * other label on the page and the values sit beside it on ONE line, so a
 * two-axis product costs two rows instead of six lines. The selected value's
 * name is no longer restated in a corner — the chip that is lit IS the answer,
 * and swatches carry their name in a tooltip and in `aria-label` (rule 3).
 *
 * The behaviour is v1's, unchanged, because it was right:
 *
 *  1. UNREACHABLE COMBINATIONS ARE DIMMED, NEVER HIDDEN. Hiding a swatch makes
 *     the catalogue look smaller than it is and makes the picker jump as you
 *     click. Dimmed + struck tells the truth: it exists, just not with what you
 *     currently have selected.
 *  2. CLICKING A DIMMED VALUE STILL WORKS. The axis you just touched wins and
 *     the others repair around it (see applyChoice). You cannot reach a dead
 *     end, and you never see an error for a legitimate click.
 *  3. A SWATCH ALWAYS CARRIES ITS NAME. The circle is decoration; the tooltip
 *     and the `aria-label` are the content. A colour with no name is unusable
 *     to a seller who has to describe it in an ad.
 */
export function VarietyRows({
  groups,
  index,
  selection,
  onChoose,
}: {
  groups: VarietyGroup[];
  index: VariantIndex;
  selection: Record<string, string>;
  onChoose: (key: string, value: string) => void;
}) {
  const { t } = useI18n();
  if (groups.length === 0) return null;

  return (
    <>
      {groups.map((group) => (
        <Row key={group.key} label={group.label}>
          <div
            role="group"
            aria-label={group.label}
            className="flex flex-wrap items-center gap-1.5"
          >
            {group.values.map((v) => {
              const selected = selection[group.key] === v.value;
              const reachable = isReachable(index, selection, group.key, v.value);
              const common = {
                type: "button" as const,
                onClick: () => onChoose(group.key, v.value),
                "aria-pressed": selected,
                // Deliberately NOT `disabled`: an unreachable value is still a
                // legitimate thing to click (rule 2), and a disabled control is
                // skipped by keyboard navigation entirely.
                "aria-describedby": reachable ? undefined : "cs-unreachable",
                title: reachable
                  ? v.label
                  : `${v.label} — ${t("product.noCombination")}`,
              };

              if (group.kind === "swatch" && v.hex) {
                return (
                  <SwatchButton
                    key={v.value}
                    {...common}
                    swatch={v}
                    selected={selected}
                    reachable={reachable}
                  />
                );
              }
              if (group.kind === "image" && v.image) {
                return (
                  <button
                    key={v.value}
                    {...common}
                    aria-label={v.label}
                    className={cn(
                      "relative h-10 w-10 overflow-hidden rounded-[var(--radius-xs)] border bg-[var(--surface)] transition",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                      selected
                        ? "border-[var(--brand)]"
                        : "border-[var(--border)] hover:border-[var(--border-strong)]",
                      !reachable && "opacity-40 grayscale",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={v.image}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </button>
                );
              }
              return (
                <button key={v.value} {...common} className={chipClass(selected, reachable)}>
                  {v.label}
                </button>
              );
            })}
          </div>
        </Row>
      ))}

      {/* One shared description node, referenced by every dimmed control —
          rather than N copies of the same sentence in the accessibility tree. */}
      <span id="cs-unreachable" className="sr-only">
        {t("product.noCombination")}
      </span>
    </>
  );
}

/**
 * The chip shape, restored from v1.
 *
 * v2 first tried an outlined chip with a 2px inset underline when selected, on
 * the theory that a filled pill is the most reused control in this category.
 * It was wrong in practice: a tinted outline is a weak "on" state next to real
 * data, and the row of them read as disabled. A filled selection is not what
 * made this page look like anyone else's — the price slab and the card stack
 * were — so the chips go back to reading unambiguously.
 */
export function chipClass(selected: boolean, reachable = true): string {
  return cn(
    "relative min-w-[2.75rem] rounded-[var(--radius-xs)] border px-3 py-1.5 text-[13px] font-semibold transition",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
    selected
      ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--text-on-brand)] shadow-[var(--shadow-xs)]"
      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]",
    !reachable && !selected && "cs-variant-dead text-[var(--text-faint)]",
  );
}

/**
 * A market chip. Short ISO codes only — a row of full country names does not
 * fit, and the code is what a seller recognises on a SKU anyway. The selected
 * market carries a check in the accent colour rather than a flag: the flag was
 * decoration, the check is state — it says "this is the one".
 */
export function CountryChip({
  code,
  name,
  selected,
  onSelect,
}: {
  code: string;
  name: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      title={name}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[12.5px] font-bold tracking-wide transition",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
        selected
          ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--text-on-brand)] shadow-[var(--shadow-xs)]"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]",
      )}
    >
      {selected && (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-3 w-3 text-[var(--color-accent-400)]"
        >
          <path d="m5 13 4 4L19 7" />
        </svg>
      )}
      {code}
    </button>
  );
}

/**
 * A colour circle. The hex comes from the data — the server only ever labels a
 * group `swatch` when its values actually carry one, so there is no branch here
 * that has to invent a colour from a name.
 */
function SwatchButton({
  swatch,
  selected,
  reachable,
  ...rest
}: {
  swatch: VarietyValue;
  selected: boolean;
  reachable: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const fill = swatch.hex2
    ? `linear-gradient(135deg, ${swatch.hex} 0%, ${swatch.hex} 48%, ${swatch.hex2} 52%, ${swatch.hex2} 100%)`
    : (swatch.hex as string);

  return (
    <button
      {...rest}
      aria-label={swatch.label}
      className={cn(
        "cs-swatch group relative h-8 w-8 rounded-full transition",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
        selected ? "cs-swatch-on" : "cs-swatch-off",
        !reachable && !selected && "cs-variant-dead opacity-45",
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-[3px] rounded-full border border-black/10 dark:border-white/15"
        style={{ background: fill }}
      />
      {/* Hover/focus tooltip carrying the real colour name — the requirement
          that makes swatches usable rather than decorative. */}
      <span
        aria-hidden="true"
        className="cs-swatch-tip pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-[var(--radius-xs)] bg-[var(--color-neutral-900)] px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-[var(--shadow-md)] transition-opacity duration-150 dark:bg-[var(--color-neutral-0)] dark:text-[var(--color-neutral-900)]"
      >
        {swatch.label}
      </span>
    </button>
  );
}
