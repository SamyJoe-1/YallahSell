"use client";

import * as React from "react";
import CreatableSelect from "react-select/creatable";
import { cn } from "@/lib/cn";

/**
 * A free-tag multi-select (type a word, press enter), themed to match
 * `components/ui/Select` in BOTH light and dark.
 *
 * react-select ships its own light-mode palette; left unstyled it renders
 * near-white chips on the dark surface. `unstyled` + this classNames map (the
 * same one the shared Select uses, plus the multi-value entries) is what makes
 * it read the app's CSS variables instead, so it follows the theme.
 *
 * Shared by the create wizard (`ProductForm`) and the edit page
 * (`InformationPage`) — one field, one place to theme it.
 */
export function KeywordsSelect({
  value,
  onChange,
  disabled,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  disabled?: boolean;
}) {
  const id = React.useId();

  return (
    <CreatableSelect
      isMulti
      instanceId={id}
      unstyled
      isDisabled={disabled}
      // No `menuPortalTarget`: this field sits in a card that clips nothing,
      // and portalling would mean a mounted-flag effect for the SSR pass.
      menuPosition="absolute"
      value={value.map((k) => ({ value: k, label: k }))}
      onChange={(selected) => onChange(selected.map((s) => s.value))}
      placeholder="Type a keyword and press enter…"
      classNames={{
        control: ({ isFocused }) =>
          cn(
            "min-h-11 rounded-[var(--radius-md)] border bg-[var(--surface)] px-2 text-sm text-[var(--text)] transition-colors",
            isFocused
              ? "border-primary-500 ring-2 ring-[var(--ring)]/30"
              : "border-[var(--border)]",
          ),
        valueContainer: () => "px-1.5 gap-1 py-1",
        placeholder: () => "text-[var(--text-muted)]",
        input: () => "text-[var(--text)]",
        indicatorsContainer: () => "text-[var(--text-muted)]",
        indicatorSeparator: () => "bg-[var(--border)]",
        dropdownIndicator: () => "px-1.5",
        clearIndicator: () => "px-1.5",
        multiValue: () =>
          "rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden",
        multiValueLabel: () => "px-2 py-0.5 text-xs text-[var(--text)]",
        multiValueRemove: () =>
          "px-1.5 text-[var(--text-muted)] hover:bg-danger/15 hover:text-danger",
        menu: () =>
          "mt-1.5 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-lg",
        menuList: () => "p-1 max-h-64",
        option: ({ isFocused, isSelected }) =>
          cn(
            "cursor-pointer rounded-[var(--radius-xs)] px-3 py-2 text-sm",
            isSelected
              ? "bg-primary-600 text-white"
              : isFocused
                ? "bg-[var(--surface-muted)] text-[var(--text)]"
                : "text-[var(--text)]",
          ),
        noOptionsMessage: () => "px-3 py-2 text-sm text-[var(--text-muted)]",
      }}
    />
  );
}
