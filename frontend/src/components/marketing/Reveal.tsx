"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Scroll-reveal wrapper: fades/slides content in the first time it enters the
 * viewport. Pure IntersectionObserver — no animation library. Content is
 * always present in the SSR HTML (SEO-safe); reduced-motion users see it
 * instantly via the CSS fallback.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = "div",
  eager = false,
}: {
  children: React.ReactNode;
  className?: string;
  /** Stagger delay in ms. */
  delay?: number;
  as?: "div" | "li" | "article" | "section";
  /**
   * Above-the-fold content: skip the hidden-until-hydrated state. Hiding the
   * hero behind an IntersectionObserver delays LCP until React hydrates.
   */
  eager?: boolean;
}) {
  const ref = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || eager) return;
    if (typeof IntersectionObserver === "undefined") {
      el.classList.add("mk-in");
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add("mk-in");
          io.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [eager]);

  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={eager ? className : cn("mk-reveal", className)}
      style={delay ? ({ "--mk-delay": `${delay}ms` } as React.CSSProperties) : undefined}
    >
      {children}
    </Tag>
  );
}
