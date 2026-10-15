"use client";

import { useState } from "react";

/** Share links are plain <a> (work without JS); only "copy" needs the island. */
export function ShareBar({
  url,
  title,
  labels,
}: {
  url: string;
  title: string;
  labels: { share: string; copy: string; copied: string };
}) {
  const [copied, setCopied] = useState(false);
  const u = encodeURIComponent(url);
  const tt = encodeURIComponent(title);
  const links = [
    { name: "WhatsApp", href: `https://wa.me/?text=${tt}%20${u}` },
    { name: "X", href: `https://x.com/intent/post?url=${u}&text=${tt}` },
    { name: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={labels.share}>
      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{labels.share}</span>
      {links.map((l) => (
        <a
          key={l.name}
          href={l.href}
          target="_blank"
          rel="noopener nofollow"
          className="rounded-full border border-[var(--line)] px-3 py-1 text-xs font-medium transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
        >
          {l.name}
        </a>
      ))}
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {
            /* clipboard denied */
          }
        }}
        className="rounded-full border border-[var(--line)] px-3 py-1 text-xs font-medium transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
        aria-live="polite"
      >
        {copied ? labels.copied : labels.copy}
      </button>
    </div>
  );
}
