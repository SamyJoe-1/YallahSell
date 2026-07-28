"use client";

import * as React from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/Button";

/**
 * Add Product — a PAGE, not a dialog.
 *
 * The rule that decides which is which: a dialog is for a form the user can
 * hold in their head and finish in one sitting without losing the list behind
 * it. Editing a country is four fields; deleting a role is one question. Those
 * are dialogs.
 *
 * A product is not. It carries translations for three locales, a variety
 * matrix, per-country offers, per-SKU pricing and stock, media, and dimensions
 * — with steps that depend on each other (varieties must exist before SKUs can
 * be generated). Putting that in an overlay means no URL to return to, no
 * draft that survives a reload, no deep link to step 3, and a scroll container
 * fighting the page behind it.
 *
 * The form itself is the next piece of work; the route exists now so the
 * "Add product" button and the mobile centre action lead somewhere real
 * instead of to a dead `#`.
 */
export default function CreateProductPage() {
  const { t } = useI18n();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t("act.addProduct")}</h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            {t("page.products")}
          </p>
        </div>
        <Link href="/products">
          <Button size="sm" variant="outline">
            ← {t("page.products")}
          </Button>
        </Link>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border)] bg-[var(--surface)] p-10 text-center">
        <p className="text-sm font-medium">{t("wip.title")}</p>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-body)]">
          {t("wip.body")}
        </p>
      </div>
    </div>
  );
}
