"use client";

import * as React from "react";
import { localeDigits } from "@/lib/text";
import { ClockIcon } from "./icons";

/**
 * One slim countdown line, shared by both landing templates.
 *
 * Rendered empty on the server and filled after mount: the remaining time is
 * derived from the VISITOR's clock, so any value baked into the HTML would
 * both mismatch on hydration and be wrong for a cached page served hours
 * later. `suppressHydrationWarning` covers the intended difference.
 */
export function Countdown({
  endsAt,
  label,
  locale,
}: {
  endsAt: string;
  label: string;
  locale: "ar" | "en";
}) {
  const [text, setText] = React.useState("");

  React.useEffect(() => {
    const end = new Date(endsAt).getTime();
    if (Number.isNaN(end)) return;
    const pad = (n: number) => String(n).padStart(2, "0");
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      setText(
        localeDigits(
          `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`,
          locale,
        ),
      );
      return s;
    };
    if (tick() === 0) return;
    const id = window.setInterval(() => {
      if (tick() === 0) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [endsAt, locale]);

  return (
    <p className="lp-urgency">
      <ClockIcon />
      <span>{label}</span>
      <time className="lp-num" dateTime={endsAt} suppressHydrationWarning>
        {text}
      </time>
    </p>
  );
}
