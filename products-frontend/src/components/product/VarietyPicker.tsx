"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { VarietyGroup, VarietyValue } from "@/lib/catalog";
import { isReachable, type VariantIndex } from "@/lib/variants";

/**
 * Variety picker.
 *
 * Three rules, all of which come out of the same decision:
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
export function VarietyPicker({
  groups,
  index,
  selection,
  onChoose,
  className,
}: {
  groups: VarietyGroup[];
  index: VariantIndex;
  selection: Record<string, string>;
  onChoose: (key: string, value: string) => void;
  className?: string;
}) {
  const { t } = useI18n();
  if (groups.length === 0) return null;

  return (
    <div className={cn("flex flex-col gap-3.5", className)}>
      {groups.map((group) => (
        <fieldset key={group.key} className="flex flex-col gap-2">
          <legend className="flex w-full items-baseline justify-between gap-3 pb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--text-faint)]">
              {group.label}
            </span>
            <span className="text-xs font-medium text-[var(--text-body)]">
              {labelFor(group, selection[group.key])}
            </span>
          </legend>

          <div className="flex flex-wrap gap-2">
            {group.values.map((v) => {
              const selected = selection[group.key] === v.value;
              const reachable = isReachable(
                index,
                selection,
                group.key,
                v.value,
              );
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
                      "relative h-12 w-12 overflow-hidden rounded-[var(--radius-sm)] border-2 bg-[var(--surface)] transition",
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
                <button
                  key={v.value}
                  {...common}
                  className={cn(
                    "relative min-w-[2.75rem] rounded-[var(--radius-xs)] border px-3 py-1.5 text-[13px] font-semibold transition",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                    selected
                      ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--text-on-brand)] shadow-[var(--shadow-xs)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]",
                    !reachable &&
                      !selected &&
                      "cs-variant-dead text-[var(--text-faint)]",
                  )}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      {/* One shared description node, referenced by every dimmed control —
          rather than N copies of the same sentence in the accessibility tree. */}
      <span id="cs-unreachable" className="sr-only">
        {t("product.noCombination")}
      </span>
    </div>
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
        "cs-swatch group relative h-9 w-9 rounded-full transition",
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

function labelFor(group: VarietyGroup, value: string | undefined): string {
  return group.values.find((v) => v.value === value)?.label ?? "";
}
