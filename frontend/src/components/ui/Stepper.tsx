import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface Step {
  label: string;
}

const CIRCLE_RADIUS = 20; // h-10 w-10 circle, 40px / 2
const GAP = 14; // breathing room between a segment and the circle it approaches

/**
 * Wizard step indicator — numbered circles + connecting progress (guidelines §09).
 *
 * Steps lay out with `justify-between` at their natural (label-driven) width,
 * so the first and last circles sit flush against the row's own edges —
 * exactly like a plain flex row would, with no artificial inset. The
 * connecting segments are positioned from MEASURED circle centers (ResizeObserver
 * + getBoundingClientRect), not from column math: two earlier attempts —
 * per-step flex connectors, then percentage-based columns — both derived
 * segment length from label width or column position, which is never quite
 * label-length-independent. Measuring the actual rendered circle centers is
 * the only approach immune to it.
 *
 * Steps become real `<button>`s ONLY when `onStepClick` is supplied. A wizard
 * whose later steps depend on earlier ones (registration) must not offer a
 * shortcut past them, so jumping is opt-in per caller rather than a property of
 * the indicator.
 */
export function Stepper({
  steps,
  current,
  className,
  onStepClick,
  compact,
}: {
  steps: Step[];
  current: number; // 0-based index of active step
  className?: string;
  /** Supplied = every step is clickable and jumps straight there. */
  onStepClick?: (index: number) => void;
  /** Small circles and labels: for a dialog that has to fit a phone. */
  compact?: boolean;
}) {
  const radius = compact ? 9 : CIRCLE_RADIUS;
  const containerRef = useRef<HTMLDivElement>(null);
  const circleRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [centers, setCenters] = useState<number[]>([]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const containerLeft = container.getBoundingClientRect().left;
      setCenters(
        circleRefs.current.map((el) => {
          if (!el) return 0;
          const r = el.getBoundingClientRect();
          return r.left + r.width / 2 - containerLeft;
        }),
      );
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => ro.disconnect();
  }, [steps.length]);

  return (
    <div className={cn("w-full", className)}>
      <div ref={containerRef} className="relative flex justify-between">
        {centers.length === steps.length &&
          steps.slice(0, -1).map((_, i) => {
            const done = i < current;
            const segLeft = centers[i] + radius + GAP;
            const segWidth = Math.max(0, centers[i + 1] - radius - GAP - segLeft);
            return (
              <div
                key={i}
                className={cn("absolute h-0.5 rounded bg-[var(--border)]", compact ? "top-[8px]" : "top-5")}
                style={{ left: segLeft, width: segWidth }}
              >
                <div
                  className="h-full rounded bg-primary-600 transition-all duration-300"
                  style={{ width: done ? "100%" : "0%" }}
                />
              </div>
            );
          })}
        {steps.map((step, i) => {
          const done = i < current;
          const active = i === current;
          const Tag = onStepClick ? "button" : "div";
          return (
            <Tag
              key={i}
              {...(onStepClick
                ? {
                    type: "button" as const,
                    onClick: () => onStepClick(i),
                    "aria-label": `Go to step ${i + 1}: ${step.label}`,
                  }
                : {})}
              aria-current={active ? "step" : undefined}
              className={cn(
                "relative z-10 flex flex-col items-center",
                onStepClick &&
                  "cursor-pointer rounded-[var(--radius-sm)] px-1 py-0.5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
              )}
            >
              <div
                ref={(el) => {
                  circleRefs.current[i] = el;
                }}
                className={cn(
                  "grid place-items-center rounded-full border-2 font-semibold transition-colors",
                  compact ? "h-[18px] w-[18px] text-[10px]" : "h-10 w-10 text-sm",
                  done && "border-primary-600 bg-primary-600 text-white shadow-[0_0_14px_rgba(43,101,138,0.45)]",
                  active &&
                    "border-accent-400 bg-accent-400 text-primary-950 shadow-[0_0_0_4px_rgba(255,182,66,0.2),0_0_18px_rgba(255,182,66,0.55)]",
                  !done && !active && "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]",
                )}
              >
                {done ? (
                  <svg width={compact ? 10 : 16} height={compact ? 10 : 16} viewBox="0 0 20 20" fill="currentColor">
                    <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z" />
                  </svg>
                ) : (
                  i + 1
                )}
              </div>
              {/* "Enlighted" labels: soft text glow — amber for the active
                  step, primary for completed, faint for upcoming. */}
              <span
                className={cn(
                  "whitespace-nowrap font-medium",
                  compact ? "mt-0.5 text-[10px] leading-tight" : "mt-2 hidden text-[12px] sm:block",
                  active &&
                    "text-[var(--text)] [text-shadow:0_0_10px_rgba(255,182,66,0.75),0_0_22px_rgba(255,182,66,0.40)]",
                  done &&
                    "text-[var(--text)] [text-shadow:0_0_10px_rgba(43,101,138,0.55),0_0_20px_rgba(43,101,138,0.30)]",
                  !done && !active &&
                    "text-[var(--text-muted)] [text-shadow:0_0_8px_rgba(255,255,255,0.20)]",
                )}
              >
                {step.label}
              </span>
            </Tag>
          );
        })}
      </div>
    </div>
  );
}
