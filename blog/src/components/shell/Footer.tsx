import Link from "next/link";
import { type Locale, categoryPath, t } from "@/lib/i18n";
import type { Category } from "@/lib/api";
import { SITE } from "@/lib/site";

export function Footer({ locale, categories }: { locale: Locale; categories: Category[] }) {
  const d = t(locale);
  const main = `${SITE.mainUrl}${locale === "ar" ? "/ar" : ""}`;
  return (
    <footer className="mt-24 border-t border-[var(--line)] pb-20 md:pb-0">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-3">
        <div>
          <p className="text-lg font-bold">{d.brand}</p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-[var(--muted)]">{d.tagline}</p>
        </div>
        <nav aria-label={d.categories}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{d.categories}</p>
          <ul className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {categories.map((c) => (
              <li key={c.id}>
                <Link href={categoryPath(locale, c.slug)} className="hover:text-[var(--brand)]">{c.name}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="text-sm">
          <ul className="space-y-2">
            <li><a href={main} className="hover:text-[var(--brand)]">{d.mainSite}</a></li>
            <li><a href={`${main}/privacy`} className="hover:text-[var(--brand)]">{d.privacy}</a></li>
            <li><a href={`${main}/terms`} className="hover:text-[var(--brand)]">{d.terms}</a></li>
          </ul>
        </div>
      </div>
      <p className="border-t border-[var(--line)] py-6 text-center text-xs text-[var(--muted)]">
        © {new Date().getUTCFullYear()} <a href={main} className="font-semibold hover:text-[var(--brand)]">YallahSell</a>. {d.rights}
      </p>
    </footer>
  );
}
