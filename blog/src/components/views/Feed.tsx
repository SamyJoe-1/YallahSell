import Link from "next/link";
import type { AdConfig, Card } from "@/lib/api";
import { type Locale, localePath, t } from "@/lib/i18n";
import { PostCard } from "../posts/PostCard";
import { AdSlot } from "../ads/AdSlot";

/**
 * The post grid used by home, category and older-posts pages. An in-feed ad
 * card takes the 4th position (after the reader has seen real content first),
 * and a sticky half-page rail sits beside the grid on wide screens.
 *
 * Pagination is a real link to /page/<cursor> — crawlable, and each page is
 * its own ISR document (no client fetching, no infinite scroll that hides
 * posts from crawlers).
 */
export function Feed({
  locale,
  items,
  nextCursor,
  ads,
  basePath,
  firstPriority = 0,
  sidebarSlot,
}: {
  locale: Locale;
  items: Card[];
  nextCursor: string | null;
  ads: AdConfig;
  /** in-app path the /page/<cursor> segment is appended to */
  basePath: string;
  firstPriority?: number;
  sidebarSlot: "home_sidebar" | null;
}) {
  const d = t(locale);
  const cells: Array<{ card: Card; i: number } | "ad"> = items.map((card, i) => ({ card, i }));
  if (cells.length >= 4) cells.splice(3, 0, "ad");

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div>
        <div className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {cells.map((c, idx) =>
            c === "ad" ? (
              <AdSlot key={`ad-${idx}`} slot="home_infeed" config={ads} locale={locale} className="self-center" />
            ) : (
              <PostCard key={c.card.id} post={c.card} locale={locale} priority={c.i < firstPriority} />
            ),
          )}
        </div>
        {nextCursor && (
          <nav className="mt-12 flex justify-center gap-3" aria-label="Pagination">
            <Link
              href={localePath(locale, `${basePath === "/" ? "" : basePath}/page/${nextCursor}`)}
              rel="next"
              className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-6 py-3 text-sm font-semibold transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
            >
              {d.olderPosts} →
            </Link>
          </nav>
        )}
      </div>
      {sidebarSlot && (
        <div className="hidden xl:block">
          <div className="sticky top-24">
            <AdSlot slot={sidebarSlot} config={ads} locale={locale} />
          </div>
        </div>
      )}
    </div>
  );
}
