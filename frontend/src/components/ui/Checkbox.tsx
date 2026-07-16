import * as React from "react";
import { cn } from "@/lib/cn";

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: React.ReactNode;
  error?: string;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const autoId = React.useId();
    const cbId = id ?? autoId;
    return (
      <div>
        <label htmlFor={cbId} className="flex cursor-pointer items-start gap-2.5 text-sm">
          <input
            ref={ref}
            id={cbId}
            type="checkbox"
            className={cn(
              "mt-0.5 h-4.5 w-4.5 shrink-0 appearance-none rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface)] " +
                "checked:border-primary-600 checked:bg-primary-600 " +
                "bg-[length:0.9rem] bg-center bg-no-repeat checked:bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22 fill=%22white%22><path d=%22M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z%22/></svg>')] " +
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 transition-colors",
              className,
            )}
            {...props}
          />
          {label && <span className="text-[var(--text-muted)] leading-relaxed">{label}</span>}
        </label>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </div>
    );
  },
);
Checkbox.displayName = "Checkbox";
