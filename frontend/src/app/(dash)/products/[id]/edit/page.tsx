"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { ProductForm } from "@/components/product/ProductForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/**
 * Edit Product — the same component as create, with an id.
 *
 * The id is read from the route rather than passed down so the page is
 * deep-linkable and survives a reload mid-edit, which is the whole reason this
 * is a route and not an overlay.
 */
export default function EditProductPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);

  // A non-numeric id is a bad URL, not a missing product: answering it with a
  // fetch would turn a typo into a server round trip and a generic error.
  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState code={404} />;
  }
  return <ProductForm productId={id} />;
}
