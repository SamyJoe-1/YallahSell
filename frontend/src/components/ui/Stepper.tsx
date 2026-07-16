import { cn } from "@/lib/cn";

export interface Step {
  label: string;
}

/** Wizard step indicator — numbered circles + connecting progress (guidelines §09). */
export function Stepper({
  steps,
  current,
  className,
}: {
  steps: Step[];
  current: number; // 0-based index of active step
  className?: string;
}) {
  return (
    <div className={cn("w-full", className)}>
      <div className="flex items-center">
        {steps.map((step, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <div key={i} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center">
                <div
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-full border-2 text-xs font-semibold transition-colors",
                    done && "border-primary-600 bg-primary-600 text-white shadow-[0_0_14px_rgba(43,101,138,0.45)]",
                    active &&
                      "border-accent-400 bg-accent-400 text-primary-950 shadow-[0_0_0_4px_rgba(255,182,66,0.2),0_0_18px_rgba(255,182,66,0.55)]",
                    !done && !active && "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]",
                  )}
                >
                  {done ? (
                    <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor">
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
                    "mt-1.5 hidden text-[11px] font-medium sm:block",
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
              </div>
              {i < steps.length - 1 && (
                <div className="mx-2 mb-5 h-0.5 flex-1 rounded bg-[var(--border)]">
                  <div
                    className="h-full rounded bg-primary-600 transition-all duration-300"
                    style={{ width: done ? "100%" : "0%" }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
