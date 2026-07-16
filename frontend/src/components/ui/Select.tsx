"use client";

import * as React from "react";
import ReactSelect, { type Props as RSProps } from "react-select";
import { cn } from "@/lib/cn";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends Omit<RSProps<SelectOption, false>, "classNames" | "unstyled"> {
  label?: string;
  error?: string;
}

/**
 * External component (react-select) themed to the Clickshare guidelines — same
 * field height, radius, border and focus ring as our text inputs, light + dark.
 */
export function Select({ label, error, id, ...props }: SelectProps) {
  const autoId = React.useId();
  const selId = id ?? autoId;
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={selId} className="mb-1.5 block text-sm font-medium text-[var(--text)]">
          {label}
        </label>
      )}
      <ReactSelect<SelectOption, false>
        instanceId={selId}
        unstyled
        menuPortalTarget={mounted ? document.body : undefined}
        styles={{ menuPortal: (base) => ({ ...base, zIndex: 60 }) }}
        classNames={{
          control: ({ isFocused }) =>
            cn(
              "min-h-11 rounded-[var(--radius-md)] border bg-[var(--surface)] px-2 text-sm text-[var(--text)] transition-colors",
              isFocused
                ? "border-primary-500 ring-2 ring-[var(--ring)]/30"
                : error
                  ? "border-danger"
                  : "border-[var(--border)]",
            ),
          valueContainer: () => "px-1.5 gap-1",
          placeholder: () => "text-[var(--text-muted)]",
          singleValue: () => "text-[var(--text)]",
          input: () => "text-[var(--text)]",
          indicatorsContainer: () => "text-[var(--text-muted)]",
          indicatorSeparator: () => "bg-[var(--border)]",
          dropdownIndicator: () => "px-1.5",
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
        {...props}
      />
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}
