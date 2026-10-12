import * as React from "react";
import { cn } from "@/lib/cn";

type Variant =
  | "primary"
  | "accent"
  | "secondary"
  | "outline"
  | "ghost"
  | "text"
  | "danger"
  | "warning"
  | "success";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 font-medium select-none rounded-[var(--radius-md)] " +
  "transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] " +
  "focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)] disabled:opacity-50 disabled:pointer-events-none " +
  "active:translate-y-px";

const variants: Record<Variant, string> = {
  primary:
    "bg-primary-600 text-white shadow-sm hover:bg-primary-500 hover:shadow-md active:bg-primary-700",
  accent:
    "bg-accent-400 text-primary-950 shadow-sm hover:bg-accent-300 hover:shadow-md active:bg-accent-500",
  secondary:
    "bg-[var(--surface-muted)] text-[var(--text)] hover:bg-neutral-200 dark:hover:bg-[#1c2a39]",
  outline:
    "border border-[var(--border)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-muted)] hover:border-primary-300",
  ghost: "bg-transparent text-[var(--text)] hover:bg-[var(--surface-muted)]",
  text: "bg-transparent text-primary-600 dark:text-primary-300 hover:underline px-1",
  danger: "bg-danger text-white shadow-sm hover:brightness-110 active:brightness-95",
  // Same warning token Alert.tsx and the products-table row-action tone
  // already use — no new color introduced. Dark text for contrast on the
  // amber background, matching RowActionGroup/SaleTypeSections' warning tone.
  success: "bg-success text-white shadow-sm hover:brightness-110 active:brightness-95",
  warning: "bg-warning text-primary-950 shadow-sm hover:brightness-110 active:brightness-95",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-7 text-base",
};

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = "primary", size = "md", loading, fullWidth, children, disabled, ...props },
    ref,
  ) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(base, variants[variant], sizes[size], fullWidth && "w-full", className)}
      {...props}
    >
      {loading && (
        <span
          aria-hidden
          className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin"
        />
      )}
      {children}
    </button>
  ),
);
Button.displayName = "Button";
