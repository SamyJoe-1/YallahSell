"use client";

import * as React from "react";
import { yearMoment, yearMomentLabel, type YearMoment } from "@/lib/festive";
import { useFestiveMotion } from "./motion";
import { SnowflakeIcon } from "./decor";

/**
 * "10 days to 2027", a live clock on the last day, then the greeting.
 * Client-only text: public pages are prerendered, so a server-side count would
 * be frozen at build time.
 */
export function YearCountdown({ locale, className }: { locale: string; className?: string }) {
  const [label, setLabel] = React.useState("");

  React.useEffect(() => {
    let previous: YearMoment["kind"] | undefined;
    const update = (): void => {
      const next = yearMoment(new Date());
      if (previous === "clock" && next?.kind === "arrived") {
        window.dispatchEvent(new Event("fx:new-year"));
      }
      previous = next?.kind;
      setLabel(next ? yearMomentLabel(next, locale) : "");
    };
    const first = window.setTimeout(update, 0);
    const id = window.setInterval(update, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [locale]);

  if (!label) return null;
  return <span className={`fx-countdown ${className ?? ""}`}>{label}</span>;
}

/** Lets a visitor stop the snow and every festive animation (WCAG 2.2.2). */
export function FestiveMotionToggle({
  locale,
  className,
}: {
  locale: string;
  className?: string;
}) {
  const { moving, toggle } = useFestiveMotion();
  const ar = locale === "ar";
  const label = moving ? (ar ? "إيقاف الثلج" : "Stop the snow") : ar ? "تشغيل الثلج" : "Let it snow";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={`fx-toggle ${className ?? ""}`}
      data-moving={moving}
    >
      <SnowflakeIcon />
    </button>
  );
}
