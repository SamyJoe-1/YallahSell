"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Smooth height collapse/expand to EXACT content height.
 *
 * WHY NOT grid-template-rows 0fr→1fr. That CSS-only trick is cleaner on paper,
 * but animating between `fr` values is unreliable across engines — in this
 * project's runtime it interpolates to a stuck `0px` and the panel never opens.
 * Measuring the content and animating `height` is the boring, universally-safe
 * accordion, so that is what ships.
 *
 * MECHANICS. Open: set height to the measured pixel height (animates from 0),
 * then release to `auto` once the transition ends so later content changes are
 * not clipped. Close: pin the current pixel height first (you cannot animate
 * FROM `auto`), then drop to 0 on the next frame.
 *
 * `inert` while closed keeps the still-mounted controls out of the tab order
 * and off screen readers. `motion-reduce` drops the animation entirely.
 */
export function Collapse({
  open,
  id,
  className,
  children,
}: {
  open: boolean;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const inner = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState<string>(open ? "auto" : "0px");

  React.useEffect(() => {
    const el = inner.current;
    if (!el) return;

    if (open) {
      setHeight(`${el.offsetHeight}px`);
      const id = window.setTimeout(() => setHeight("auto"), 320);
      return () => window.clearTimeout(id);
    }

    // Closing: pin the real height, then collapse to 0 on the next frame.
    setHeight(`${el.offsetHeight}px`);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setHeight("0px"));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [open]);

  return (
    <div
      id={id}
      inert={!open}
      style={{ height }}
      className={cn(
        "overflow-hidden transition-[height] duration-300 ease-[var(--ease-out)] motion-reduce:transition-none",
        className,
      )}
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}
