import * as React from "react";
import { cn } from "@/lib/cn";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  success?: string;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

const fieldBase =
  "h-11 w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-3.5 text-sm text-[var(--text)] " +
  "placeholder:text-[var(--text-muted)] transition-colors outline-none " +
  "focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30 disabled:opacity-60 disabled:cursor-not-allowed";

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, hint, success, leftIcon, rightSlot, id, ...props }, ref) => {
    const autoId = React.useId();
    const inputId = id ?? autoId;
    const stateBorder = error
      ? "border-danger focus:border-danger focus:ring-danger/30"
      : success
        ? "border-success focus:border-success focus:ring-success/30"
        : "border-[var(--border)]";
    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="mb-1.5 block text-sm font-medium text-[var(--text)]"
          >
            {label}
          </label>
        )}
        <div className="relative">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={!!error}
            className={cn(
              fieldBase,
              stateBorder,
              leftIcon && "pl-10",
              rightSlot && "pr-11",
              className,
            )}
            {...props}
          />
          {rightSlot && (
            <span className="absolute right-2 top-1/2 -translate-y-1/2">{rightSlot}</span>
          )}
        </div>
        {error ? (
          <p className="mt-1.5 text-xs text-danger">{error}</p>
        ) : success ? (
          <p className="mt-1.5 text-xs text-success">{success}</p>
        ) : hint ? (
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">{hint}</p>
        ) : null}
      </div>
    );
  },
);
Input.displayName = "Input";
