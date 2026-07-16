import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Surface card — 18px radius, 1px border (guidelines §06), glassmorphism by
 * default (owner request 2026-07-15): translucent surface, backdrop blur, and
 * a hairline top highlight. Pass `solid` for an opaque surface (e.g. over
 * busy imagery where blur would hurt readability).
 */
export function Card({
  className,
  solid,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { solid?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-lg)] border",
        solid
          ? "border-[var(--border)] bg-[var(--surface)] shadow-md"
          : "border-[var(--border)]/70 bg-[var(--surface)]/60 backdrop-blur-2xl backdrop-saturate-150 " +
              "shadow-[0_8px_32px_rgba(15,40,60,0.10),inset_0_1px_0_0_rgba(255,255,255,0.40)] " +
              "dark:shadow-[0_8px_32px_rgba(0,0,0,0.40),inset_0_1px_0_0_rgba(255,255,255,0.08)]",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-6 pb-0", className)} {...props} />;
}
export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-6", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn("font-display text-xl font-semibold tracking-tight text-[var(--text)]", className)}
      {...props}
    />
  );
}
export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-1 text-sm text-[var(--text-muted)]", className)} {...props} />;
}
