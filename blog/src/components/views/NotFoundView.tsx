import Link from "next/link";
import { getCategories, getRecent } from "@/lib/api";
import { type Locale, localePath, t } from "@/lib/i18n";
import { Header } from "../shell/Header";
import { PostCard } from "../posts/PostCard";
import { SearchOverlay } from "../islands/SearchOverlay";

/** Branded 404 (seo-launch #9) — real 404 status, nav, search, and fresh links out. */
export async function NotFoundView({ locale }: { locale: Locale }) {
  const d = t(locale);
  const [categories, recent] = await Promise.all([
    getCategories(locale).catch(() => []),
    getRecent(locale, 3).catch(() => []),
  ]);
  return (
    <>
      <Header locale={locale} categories={categories} />
      <main id="main" className="mx-auto max-w-7xl px-4 py-20 text-center sm:px-6">
        <p className="text-7xl font-extrabold tracking-tight text-[var(--brand)]">404</p>
        <h1 className="mt-4 text-3xl font-bold">{d.notFoundTitle}</h1>
        <p className="mx-auto mt-3 max-w-md text-[var(--muted)]">{d.notFoundBody}</p>
        <div className="mt-8"><SearchOverlay locale={locale} variant="hero" /></div>
        <Link href={localePath(locale, "/")} className="mt-6 inline-block rounded-full bg-[var(--brand)] px-6 py-3 font-semibold text-[var(--brand-ink)]">
          {d.backHome}
        </Link>
        {recent.length > 0 && (
          <div className="mt-16 grid gap-6 text-start sm:grid-cols-3">
            {recent.map((p) => (
              <PostCard key={p.id} post={p} locale={locale} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
