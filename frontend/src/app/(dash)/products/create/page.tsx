"use client";

import { ProductForm } from "@/components/product/ProductForm";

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
 * The form itself is shared with /products/[id]/edit — same component, same
 * validation, so a field added here cannot be missing there.
 */
export default function CreateProductPage() {
  return <ProductForm />;
}
