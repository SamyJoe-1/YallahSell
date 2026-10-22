"use client";

import * as React from "react";
import Link from "next/link";
import { localeDigits } from "@/lib/text";
import { useStore } from "./StoreClient";

/**
 * 089 — the two content blocks that need the browser.
 */

/**
 * The offer countdown. The time left is computed HERE, per visitor, from the
 * stored end date — never rendered on the server (whose cached HTML would
 * freeze it) and never cached. Before hydration it renders the band without
 * the boxes, so no server/client mismatch; past the end the band removes
 * itself (an expired "offer ends in 00:00:00" is a lie on the page).
 */
export function CountdownBand({
  endsAt,
  title,
  subtitle,
  cta,
  href,
}: {
  endsAt: string;
  title?: string | null;
  subtitle?: string | null;
  cta?: string | null;
  href?: string | null;
}) {
  const { copy, locale } = useStore();
  const end = React.useMemo(() => Date.parse(endsAt), [endsAt]);
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, []);

  if (now !== null && now >= end) return null;
  const left = now === null ? null : Math.max(0, end - now);
  const parts =
    left === null
      ? null
      : [
          [Math.floor(left / 86_400_000), copy.cdDays],
          [Math.floor(left / 3_600_000) % 24, copy.cdHours],
          [Math.floor(left / 60_000) % 60, copy.cdMins],
          [Math.floor(left / 1000) % 60, copy.cdSecs],
        ];

  return (
    <section className="st-wrap st-th-section st-blk st-cd-wrap">
      <div className="st-cd">
        <div className="st-cd-copy">
          {title ? <b className="st-cd-title">{title}</b> : null}
          {subtitle ? <span className="st-cd-sub">{subtitle}</span> : null}
          {cta && href ? (
            <Link href={href} className="st-cd-btn">
              {cta}
            </Link>
          ) : null}
        </div>
        <ul className="st-cd-boxes" aria-live="off">
          {(parts ?? [[0, copy.cdDays], [0, copy.cdHours], [0, copy.cdMins], [0, copy.cdSecs]]).map(([v, label], i) => (
            <li key={i} data-pending={parts ? undefined : "1"}>
              <b className="st-num">{localeDigits(String(v).padStart(2, "0"), locale)}</b>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * Product tabs: one tab per list (best sellers, newest, each category). Every
 * panel is server-rendered and present in the HTML (crawlers and no-JS
 * visitors see all products); this island only toggles which one shows.
 */
export function ProductTabs({
  head,
  tabs,
}: {
  head: React.ReactNode;
  tabs: { label: string; panel: React.ReactNode }[];
}) {
  const [on, setOn] = React.useState(0);
  const id = React.useId();
  return (
    <section className="st-th-section st-ptabs">
      <div className="st-wrap">
        {head}
        <div className="st-ptabs-bar" role="tablist">
          {tabs.map((t, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              id={`${id}-t${i}`}
              aria-controls={`${id}-p${i}`}
              aria-selected={on === i}
              className="st-ptab"
              onClick={() => setOn(i)}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tabs.map((t, i) => (
          <div key={i} role="tabpanel" id={`${id}-p${i}`} aria-labelledby={`${id}-t${i}`} hidden={on !== i}>
            {t.panel}
          </div>
        ))}
      </div>
    </section>
  );
}
