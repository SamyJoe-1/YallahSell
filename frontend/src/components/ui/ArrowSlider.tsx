"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

/** A horizontal strip with left/right arrow buttons (hidden at either end). */
export function ArrowSlider({
  children,
  className,
  role,
  label,
}: {
  children: React.ReactNode;
  className?: string;
  role?: string;
  label?: string;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [start, setStart] = React.useState(true);
  const [end, setEnd] = React.useState(true);

  const measure = React.useCallback((): void => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const x = Math.abs(el.scrollLeft); // RTL scrollLeft is negative
    setStart(x <= 2);
    setEnd(x >= max - 2);
  }, []);

  React.useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const go = (dir: 1 | -1): void => {
    const el = ref.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollBy({ left: dir * (rtl ? -1 : 1) * el.clientWidth * 0.8, behavior: "smooth" });
  };

  const btn =
    "absolute top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-strong)] shadow-md hover:bg-[var(--surface-muted)]";

  return (
    <div className="relative">
      {!start ? (
        <button type="button" aria-label="Previous" onClick={() => go(-1)} className={cn(btn, "start-0 -translate-x-1/3 rtl:translate-x-1/3")}>
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
        </button>
      ) : null}
      <div
        ref={ref}
        role={role}
        aria-label={label}
        onScroll={measure}
        className={cn("flex snap-x gap-2 overflow-x-auto scroll-smooth pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}
      >
        {children}
      </div>
      {!end ? (
        <button type="button" aria-label="Next" onClick={() => go(1)} className={cn(btn, "end-0 translate-x-1/3 rtl:-translate-x-1/3")}>
          <ChevronRight className="h-4 w-4 rtl:rotate-180" />
        </button>
      ) : null}
    </div>
  );
}
