"use client";

import * as React from "react";
import { CountryFlag } from "@/lib/flag";
import { MARKETS } from "@/lib/analytics/mock";
import { MultiPicker, type PickerOption } from "./MultiPicker";

interface Props {
  value: string[];
  onChange: (codes: string[]) => void;
}

/**
 * Market filter.
 *
 * Multi-select rather than a single country dropdown, because the questions
 * this dashboard exists to answer are comparative: "the Gulf versus the
 * Maghreb", "everything except Iraq". A single-choice control forces those into
 * three separate page loads and a mental subtraction.
 *
 * Empty selection means ALL markets — see `MultiPicker` for why that is spelled
 * out on the trigger instead of rendering as an empty state.
 */
export function CountryPicker({ value, onChange }: Props) {
  const options: PickerOption[] = React.useMemo(
    () =>
      MARKETS.map((m) => ({
        value: m.code,
        label: m.name,
        hint: m.code,
        icon: <CountryFlag code={m.code} size={16} className="shrink-0 rounded-[2px]" />,
      })),
    [],
  );

  return (
    <MultiPicker
      options={options}
      value={value}
      onChange={onChange}
      allLabel="All markets"
      noun="markets"
      icon={<GlobeIcon />}
      adornment={(selected) => (
        <span className="flex -space-x-1.5">
          {selected.slice(0, 3).map((c) => (
            <CountryFlag
              key={c}
              code={c}
              size={14}
              className="rounded-[2px] ring-1 ring-[var(--surface)]"
            />
          ))}
        </span>
      )}
    />
  );
}

function GlobeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
      <path
        d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
