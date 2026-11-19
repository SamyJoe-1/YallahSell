import * as React from "react";
import Image from "next/image";
import type { Block, Locale, Localized, Shot } from "@/content/types";
import { tr } from "@/lib/locale";
import { ui } from "@/lib/ui-strings";
import { cn } from "@/lib/cn";
import { RichText } from "./RichText";
import { ShotViewer } from "./ShotViewer";
import { CopyButton } from "./CopyButton";

/**
 * The block renderer.
 *
 * Every visual decision lives here and nowhere else. A content file names a
 * block kind and supplies text; it can neither pass a class name nor choose a
 * colour. That is the constraint that keeps forty pages looking like one
 * document instead of forty.
 */

function T({ value, locale }: { value: Localized; locale: Locale }) {
  return <RichText text={tr(value, locale)} />;
}

/* ── Screenshot ──────────────────────────────────────────────────────────── */

function ShotFigure({ shot, locale }: { shot: Shot; locale: Locale }) {
  const src = `/shots/${shot.src}`;
  const alt = tr(shot.alt, locale);
  return (
    <figure className="m-0">
      <ShotViewer src={src} alt={alt}>
        <Image
          src={src}
          alt={alt}
          width={shot.width}
          height={shot.height}
          className="h-auto w-full"
          // Screenshots of a dashboard are dense text. Next's default quality
          // turns 11px table labels into mush, which defeats the purpose of
          // showing the real screen at all.
          quality={92}
          sizes="(max-width: 1280px) 100vw, 760px"
        />
      </ShotViewer>
      {shot.caption && (
        <figcaption className="mt-2 text-[12.5px] leading-relaxed text-[var(--text-faint)]">
          <T value={shot.caption} locale={locale} />
        </figcaption>
      )}
    </figure>
  );
}

/* ── Individual blocks ───────────────────────────────────────────────────── */

const NOTE_STYLE = {
  info: {
    bar: "bg-[var(--color-info)]",
    tint: "bg-[color-mix(in_srgb,var(--color-info)_9%,transparent)]",
  },
  success: {
    bar: "bg-[var(--color-success)]",
    tint: "bg-[color-mix(in_srgb,var(--color-success)_9%,transparent)]",
  },
  warn: {
    bar: "bg-[var(--color-warning)]",
    tint: "bg-[color-mix(in_srgb,var(--color-warning)_11%,transparent)]",
  },
  danger: {
    bar: "bg-[var(--color-danger)]",
    tint: "bg-[color-mix(in_srgb,var(--color-danger)_9%,transparent)]",
  },
} as const;

function BlockView({
  block,
  locale,
  dense,
}: {
  block: Block;
  locale: Locale;
  dense?: boolean;
}) {
  switch (block.kind) {
    case "h": {
      const Tag = block.level === 2 ? "h2" : "h3";
      return (
        <Tag
          id={block.id}
          className={cn(
            "scroll-mt-28 font-semibold tracking-[-0.01em] text-[var(--text-heading)]",
            block.level === 2 ? "mt-12 text-[22px] first:mt-0" : "mt-8 text-[17px] first:mt-0",
          )}
        >
          <T value={block.text} locale={locale} />
        </Tag>
      );
    }

    case "p":
      return (
        <p
          className={cn(
            "leading-[1.75] text-[var(--text-body)]",
            dense ? "text-[14px]" : "text-[15px]",
          )}
        >
          <T value={block.text} locale={locale} />
        </p>
      );

    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag
          className={cn(
            "space-y-2 ps-5 leading-[1.7] text-[var(--text-body)] marker:text-[var(--text-faint)]",
            block.ordered ? "list-decimal" : "list-disc",
            dense ? "text-[14px]" : "text-[15px]",
          )}
        >
          {block.items.map((item, i) => (
            <li key={i} className="ps-1">
              <T value={item} locale={locale} />
            </li>
          ))}
        </Tag>
      );
    }

    case "shot":
      return <ShotFigure shot={block.shot} locale={locale} />;

    /**
     * Screenshot beside its explanation. The image column is `sticky` so that
     * on a long field-by-field walkthrough the screen being described stays on
     * screen while the reader scrolls its explanation — the single most useful
     * behaviour on the whole site, and the reason this is not just two divs.
     */
    case "split": {
      const shotFirst = (block.side ?? "start") === "start";
      /*
        Side by side only from `xl` up.
        Below that the two columns land near 330px each, which is narrower than
        the screenshot needs to stay readable AND narrower than the prose wants
        — the worst of both. So on a smaller screen the picture goes full width
        with its explanation underneath, which is the same information in the
        order a narrow screen can actually carry it.
      */
      return (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:gap-10">
          <div className={cn("xl:self-start", shotFirst ? "xl:order-1" : "xl:order-2")}>
            <div className="xl:sticky xl:top-[calc(var(--topbar-h)+24px)]">
              <ShotFigure shot={block.shot} locale={locale} />
            </div>
          </div>
          <div className={cn("min-w-0 space-y-4", shotFirst ? "xl:order-2" : "xl:order-1")}>
            {block.body.map((b, i) => (
              <BlockView key={i} block={b} locale={locale} dense />
            ))}
          </div>
        </div>
      );
    }

    case "fields":
      return (
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-card)]">
          {block.title && (
            <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-4 py-2.5 text-[13px] font-semibold text-[var(--text-heading)]">
              <T value={block.title} locale={locale} />
            </div>
          )}
          <ul className="divide-y divide-[var(--border-subtle)]">
            {block.rows.map((row, i) => (
              <li key={i} className="px-4 py-3.5">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-mono text-[13px] font-semibold text-[var(--text-heading)]">
                    {tr(row.name, locale)}
                    {/*
                      An asterisk, not the word "optional" — it is what the
                      product's own forms use, and the doc must not teach a
                      second convention for the same idea.
                    */}
                    {row.required && (
                      <span
                        className="ms-0.5 text-[var(--color-danger)]"
                        title={ui("required", locale)}
                      >
                        *
                      </span>
                    )}
                  </span>
                  {row.type && (
                    <span className="rounded-full border border-[var(--border)] px-2 py-px text-[11px] font-medium text-[var(--text-faint)]">
                      {tr(row.type, locale)}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[13.5px] leading-[1.65] text-[var(--text-body)]">
                  <T value={row.desc} locale={locale} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      );

    case "steps":
      return (
        <ol className="space-y-4">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-3.5">
              <span
                className="mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold text-[var(--text-on-brand)]"
                style={{ background: "var(--brand-grad)" }}
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold text-[var(--text-heading)]">
                  <T value={item.title} locale={locale} />
                </p>
                <p className="mt-1 text-[14px] leading-[1.7] text-[var(--text-body)]">
                  <T value={item.body} locale={locale} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      );

    case "note": {
      const s = NOTE_STYLE[block.tone];
      return (
        <div
          className={cn(
            "relative overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] px-4 py-3.5",
            s.tint,
          )}
        >
          <span className={cn("absolute inset-y-0 start-0 w-[3px]", s.bar)} aria-hidden="true" />
          {block.title && (
            <p className="mb-1 text-[13px] font-bold uppercase tracking-[0.04em] text-[var(--text-heading)]">
              <T value={block.title} locale={locale} />
            </p>
          )}
          <p className="text-[14px] leading-[1.7] text-[var(--text-body)]">
            <T value={block.text} locale={locale} />
          </p>
        </div>
      );
    }

    case "table":
      return (
        // Wide tables scroll inside their own box; the page body must never
        // scroll sideways.
        <div className="doc-scroll overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
          <table className="w-full min-w-[520px] border-collapse text-[13.5px]">
            <thead>
              <tr className="bg-[var(--surface-sunken)]">
                {block.head.map((h, i) => (
                  <th
                    key={i}
                    className="border-b border-[var(--border)] px-3.5 py-2.5 text-start font-semibold text-[var(--text-heading)]"
                  >
                    <T value={h} locale={locale} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i} className="bg-[var(--surface-card)]">
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      className="border-b border-[var(--border-subtle)] px-3.5 py-2.5 align-top leading-[1.6] text-[var(--text-body)]"
                    >
                      <T value={cell} locale={locale} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case "flow":
      return (
        <ol className="flex flex-wrap items-stretch gap-2">
          {block.items.map((item, i) => (
            <li
              key={i}
              className="flex min-w-[150px] flex-1 flex-col rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-card)] px-3 py-2.5"
            >
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]">
                <span
                  className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] font-mono text-[9px] font-bold text-[var(--brand)]"
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <T value={item.label} locale={locale} />
              </span>
              <span className="mt-1 text-[12.5px] leading-[1.55] text-[var(--text-muted)]">
                <T value={item.desc} locale={locale} />
              </span>
            </li>
          ))}
        </ol>
      );

    case "code":
      return (
        <div className="relative" dir="ltr">
          <CopyButton
            text={block.code}
            label={ui("copy", locale)}
            doneLabel={ui("copied", locale)}
            className="absolute right-2 top-2 z-10"
          />
          <pre
            className="doc-scroll overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-code)] p-3.5 pe-16 text-[12.5px] leading-[1.65]"
            // Code is never translated, so it never flips direction — an RTL page
            // rendering a shell command right-to-left is unreadable.
            dir="ltr"
          >
            <code className="font-mono text-[var(--text-heading)]">{block.code}</code>
          </pre>
        </div>
      );
  }
}

export function Blocks({ blocks, locale }: { blocks: Block[]; locale: Locale }) {
  return (
    <div className="space-y-5">
      {blocks.map((b, i) => (
        <BlockView key={i} block={b} locale={locale} />
      ))}
    </div>
  );
}
