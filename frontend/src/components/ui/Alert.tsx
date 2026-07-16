import * as React from "react";
import { cn } from "@/lib/cn";

type Tone = "success" | "info" | "warning" | "error";

const tones: Record<Tone, string> = {
  success: "border-success/30 bg-success/10 text-success",
  info: "border-info/30 bg-info/10 text-info",
  warning: "border-warning/30 bg-warning/10 text-[#9a6b00] dark:text-warning",
  error: "border-danger/30 bg-danger/10 text-danger",
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-[var(--radius-md)] border px-3.5 py-2.5 text-sm",
        tones[tone],
        className,
      )}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <p className={cn(title && "mt-0.5 opacity-90")}>{children}</p>}
    </div>
  );
}
