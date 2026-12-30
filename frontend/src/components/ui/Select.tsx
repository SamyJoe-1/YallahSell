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
  /**
   * Why the selection is invalid. Rendered sr-only — the visible signal is the
   * red control, the spoken one is the form's toast. Matches FieldShell so a
   * flagged select and a flagged text input look and behave identically.
   */
  error?: string;
  /** Flag the control red. Defaults to "there is an error". */
  invalid?: boolean;
  /** Small on phones, the normal size from `sm` up. */
  compact?: boolean;
}

/**
 * External component (react-select) themed to the YallahSell guidelines — same
 * field height, radius, border and focus ring as our text inputs, light + dark.
 */
export function Select({ label, error, invalid, id, compact, ...props }: SelectProps) {
  const autoId = React.useId();
  const selId = id ?? autoId;
  const flagged = invalid ?? Boolean(error);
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
        // Flip upward when there is no room below, and never scroll the page
        // to fit the menu (that is what added dead height under pop-ups).
        menuPlacement="auto"
        menuShouldScrollIntoView={false}
        menuPortalTarget={mounted ? document.body : undefined}
        // Above the Modal scrim/card (`z-[90]`). Both this menu and the Modal
        // portal to <body>, so they are z-index siblings — anything lower than
        // the Modal renders BEHIND it, which is how an in-dialog country picker
        // ends up with its list hidden under the dialog.
        styles={{ menuPortal: (base) => ({ ...base, zIndex: 100 }) }}
        classNames={{
          control: ({ isFocused }) =>
            cn(
              "min-h-11 rounded-[var(--radius-md)] border bg-[var(--surface)] px-2 text-sm text-[var(--text)] transition-colors",
              compact && "max-sm:min-h-8! max-sm:rounded-[var(--radius-sm)] max-sm:px-1 max-sm:text-xs",
              // Invalid outranks focus: focusing the control the form just
              // flagged must not erase the flag while the user reads it.
              flagged
                ? cn(
                    "border-danger ring-2",
                    isFocused ? "ring-danger/50" : "ring-danger/35",
                  )
                : isFocused
                  ? "border-primary-500 ring-2 ring-[var(--ring)]/30"
                  : "border-[var(--border)]",
            ),
          valueContainer: () => "px-1.5 gap-1",
          placeholder: () => "text-[var(--text-muted)]",
          singleValue: () => "text-[var(--text)]",
          input: () => "text-[var(--text)]",
          indicatorsContainer: () => "text-[var(--text-muted)]",
          indicatorSeparator: () => cn("bg-[var(--border)]", compact && "max-sm:hidden"),
          dropdownIndicator: () => cn("px-1.5", compact && "max-sm:px-0.5 max-sm:[&_svg]:size-4"),
          menu: () =>
            "mt-1.5 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-lg",
          menuList: () => "p-1 max-h-64",
          groupHeading: () =>
            "px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]",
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
      {error && (
        <p role="alert" className="sr-only">
          {error}
        </p>
      )}
    </div>
  );
}
