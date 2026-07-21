"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export function ComingSoon() {
  const { t } = useI18n();
  return (
    <div className="mx-auto grid max-w-7xl place-items-center px-4 py-28 sm:px-6">
      <div className="text-center">
        <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-[var(--radius-xl)] bg-[image:var(--brand-grad)] text-2xl text-white shadow-[var(--shadow-brand)]">
          ⏳
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight">
          {t("product.comingSoon")}
        </h1>
        <p className="mt-3 text-[var(--text-muted)]">{t("product.comingSoonSub")}</p>
        <Link
          href="/all-products"
          className="mt-8 inline-flex items-center gap-2 rounded-full bg-[image:var(--brand-grad)] px-6 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-brand)] transition-transform hover:scale-[1.02]"
        >
          {t("nav.allProducts")} →
        </Link>
      </div>
    </div>
  );
}
