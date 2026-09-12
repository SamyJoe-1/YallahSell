import * as React from "react";
import Link from "next/link";
import type { HlTone } from "@/content/types";

/**
 * The inline markup parser.
 *
 * Content is plain text, so nothing here ever reaches `dangerouslySetInnerHTML`
 * — the output is React elements built from matched groups. That is the whole
 * security story of this component, and it is why the site accepts no HTML in
 * content even though HTML would have been less code.
 *
 * Supported (see content/types.ts for the authoring contract):
 *   **bold**  `code`  ==key==  !!warn!!  ++good++  ~~bad~~  [label](href)
 */

const TOKEN =
  /\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|==([^=]+)==|!!([^!]+)!!|\+\+([^+]+)\+\+|~~([^~]+)~~/g;

const HL_CLASS: Record<HlTone, string> = {
  key: "bg-[var(--hl-key-bg)] text-[var(--hl-key-fg)]",
  warn: "bg-[var(--hl-warn-bg)] text-[var(--hl-warn-fg)]",
  good: "bg-[var(--hl-good-bg)] text-[var(--hl-good-fg)]",
  bad: "bg-[var(--hl-bad-bg)] text-[var(--hl-bad-fg)]",
};

function Hl({ tone, children }: { tone: HlTone; children: React.ReactNode }) {
  return (
    <mark
      className={`rounded-[4px] px-[0.28em] py-[0.08em] font-semibold decoration-clone ${HL_CLASS[tone]}`}
    >
      {children}
    </mark>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--surface-code)] px-[0.35em] py-[0.1em] font-mono text-[0.86em] text-[var(--text-heading)]">
      {children}
    </code>
  );
}

/**
 * An absolute URL leaves this site, so it opens in a new tab — the reader is
 * meant to keep the doc open beside the thing it describes and follow along,
 * which is the entire point of a doc site sitting next to a dashboard. An
 * internal link navigates in place; opening those in new tabs would leave a
 * trail of twenty tabs behind a single reading session.
 */
function Anchor({ href, children }: { href: string; children: React.ReactNode }) {
  const external = /^https?:\/\//i.test(href);
  const className =
    "font-medium text-[var(--brand)] underline decoration-[color-mix(in_srgb,var(--brand)_45%,transparent)] underline-offset-[3px] transition-colors hover:decoration-[var(--brand)]";
  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="ms-[0.25em] inline-block h-[0.78em] w-[0.78em] align-[-0.02em]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 4h6v6" />
          <path d="M20 4 10 14" />
          <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
        </svg>
      </a>
    );
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

export function RichText({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let cursor = 0;
  let n = 0;
  // `TOKEN` is a module-level /g regex, so its lastIndex must be reset before
  // each parse — otherwise the second paragraph on a page starts scanning from
  // wherever the first one stopped and silently loses its first match.
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(text); m !== null; m = TOKEN.exec(text)) {
    if (m.index > cursor) out.push(text.slice(cursor, m.index));
    const [, label, href, code, bold, key, warn, good, bad] = m;
    const k = `t${n++}`;
    if (label !== undefined && href !== undefined) {
      out.push(
        <Anchor key={k} href={href}>
          {label}
        </Anchor>,
      );
    } else if (code !== undefined) out.push(<Code key={k}>{code}</Code>);
    else if (bold !== undefined)
      out.push(
        <strong key={k} className="font-semibold text-[var(--text-heading)]">
          {bold}
        </strong>,
      );
    else if (key !== undefined) out.push(<Hl key={k} tone="key">{key}</Hl>);
    else if (warn !== undefined) out.push(<Hl key={k} tone="warn">{warn}</Hl>);
    else if (good !== undefined) out.push(<Hl key={k} tone="good">{good}</Hl>);
    else if (bad !== undefined) out.push(<Hl key={k} tone="bad">{bad}</Hl>);
    cursor = m.index + m[0].length;
  }
  if (cursor < text.length) out.push(text.slice(cursor));
  return <>{out}</>;
}

/** Plain-text form of a marked-up string — for search indexing and meta tags. */
export function stripMarkup(text: string): string {
  return text.replace(TOKEN, (_m, label, _href, code, bold, key, warn, good, bad) =>
    label ?? code ?? bold ?? key ?? warn ?? good ?? bad ?? "",
  );
}
