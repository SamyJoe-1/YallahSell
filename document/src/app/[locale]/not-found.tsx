import Link from "next/link";

/**
 * 404 inside a locale. Deliberately bilingual rather than locale-aware: a
 * not-found render has no route params to read a locale from, and guessing
 * wrong means showing a lost reader a message in a language they do not speak.
 */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl py-20 text-center">
      <p className="font-mono text-[52px] font-bold leading-none text-[var(--text-faint)]">404</p>
      <p className="mt-5 text-[17px] font-semibold text-[var(--text-heading)]">
        That page does not exist.
      </p>
      <p dir="rtl" lang="ar" className="mt-1 text-[17px] font-semibold text-[var(--text-heading)]">
        هذه الصفحة غير موجودة.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link
          href="/en"
          className="rounded-[var(--radius-sm)] px-4 py-2 text-[13px] font-semibold text-[var(--text-on-brand)]"
          style={{ background: "var(--brand-grad)" }}
        >
          Back to the overview
        </Link>
        <Link
          href="/ar"
          lang="ar"
          className="rounded-[var(--radius-sm)] border border-[var(--border)] px-4 py-2 text-[13px] font-semibold text-[var(--text-heading)]"
        >
          العودة إلى النظرة العامة
        </Link>
      </div>
    </div>
  );
}
