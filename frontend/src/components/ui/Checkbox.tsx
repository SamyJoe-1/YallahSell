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
            /* Paint comes from the app-level control style in globals.css
               (`NATIVE FORM CONTROLS`) — this component only owns layout, so
               the checkbox here and the ones in filters/tables can never
               drift apart. */
            className={cn("mt-0.5", className)}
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
