import * as React from "react";
import Link from "next/link";
import type { DocPage, Locale } from "@/content/types";
import { neighbours } from "@/content/registry";
import { tr } from "@/lib/locale";
import { ui } from "@/lib/ui-strings";
import { pageToMarkdown } from "@/lib/to-markdown";
import { Blocks } from "./Blocks";
import { DownloadMdButton } from "./DownloadMdButton";
import { RichText, stripMarkup } from "./RichText";

/**
 * One documentation page: lede, body, in-page contents, and the pair of links
 * that walk the whole site in sidebar order.
 *
 * The contents column is rendered from the page's own `h` blocks rather than
 * scraped from the DOM after mount. Scraping means the list is empty on the
 * server, so it pops in after hydration and is invisible to a crawler — on a
 * site whose entire job is being found and read, that is the wrong trade.
 */
export function Article({ page, locale }: { page: DocPage; locale: Locale }) {
  const headings = page.blocks.filter((b) => b.kind === "h");
  const { prev, next } = neighbours(page.slug);

  /*
    The contents column appears only from `2xl`. Between `xl` and `2xl` the
    article is already running two columns of its own for every screenshot, and
    a third rail there costs the picture the 200px that decide whether its
    table labels are readable. The headings stay reachable — they are in the
    page, with anchors.
  */
  return (
    <div className="grid gap-10 2xl:grid-cols-[minmax(0,1fr)_200px]">
      <article className="min-w-0">
        <header className="mb-8">
          <div className="mb-3 flex justify-end">
            <DownloadMdButton
              markdown={pageToMarkdown(page, locale)}
              filename={`${page.slug.replace(/\//g, "-") || "index"}.${locale}.md`}
              label={ui("downloadMd", locale)}
            />
          </div>
          <h1 className="text-[30px] font-bold leading-[1.2] tracking-[-0.02em] text-[var(--text-heading)] sm:text-[34px]">
            {tr(page.title, locale)}
          </h1>
          <p className="mt-3 text-[16px] leading-[1.65] text-[var(--text-muted)]">
            <RichText text={tr(page.summary, locale)} />
          </p>
        </header>

        <Blocks blocks={page.blocks} locale={locale} />

        {(prev || next) && (
          <nav className="mt-16 grid gap-3 border-t border-[var(--border)] pt-6 sm:grid-cols-2">
            {prev ? (
              <Link
                href={`/${locale}/${prev.slug}`}
                className="group rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-card)] px-4 py-3 transition-colors hover:border-[var(--brand)]"
              >
                <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-faint)]">
                  {ui("previous", locale)}
                </span>
                <span className="mt-0.5 block text-[14px] font-semibold text-[var(--text-heading)] group-hover:text-[var(--brand)]">
                  {tr(prev.title, locale)}
                </span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link
                href={`/${locale}/${next.slug}`}
                className="group rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-card)] px-4 py-3 text-end transition-colors hover:border-[var(--brand)] sm:col-start-2"
              >
                <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-faint)]">
                  {ui("next", locale)}
                </span>
                <span className="mt-0.5 block text-[14px] font-semibold text-[var(--text-heading)] group-hover:text-[var(--brand)]">
                  {tr(next.title, locale)}
                </span>
              </Link>
            )}
          </nav>
        )}
      </article>

      {headings.length > 1 && (
        <aside className="hidden 2xl:block">
          <div className="sticky top-[calc(var(--topbar-h)+24px)]">
            <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.09em] text-[var(--text-faint)]">
              {ui("onThisPage", locale)}
            </p>
            <ul className="space-y-1.5 border-s border-[var(--border)] ps-3">
              {headings.map((h) => (
                <li key={h.id}>
                  <a
                    href={`#${h.id}`}
                    className={`block text-[12.5px] leading-[1.5] text-[var(--text-muted)] transition-colors hover:text-[var(--brand)] ${
                      h.level === 3 ? "ps-3" : ""
                    }`}
                  >
                    {stripMarkup(tr(h.text, locale))}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      )}
    </div>
  );
}
