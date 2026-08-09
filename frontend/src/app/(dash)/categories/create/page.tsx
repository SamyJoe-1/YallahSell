"use client";

import { CategoryForm } from "../CategoryForm";

/** Add a category — a page, not a dialog. Shares its form with the edit route. */
export default function CreateCategoryPage() {
  return <CategoryForm />;
}
