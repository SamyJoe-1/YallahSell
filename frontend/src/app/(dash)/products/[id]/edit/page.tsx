"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { InformationPage } from "@/components/product/InformationPage";
import { ErrorState } from "@/components/feedback/ErrorState";

/**
 * PART 1 — the product's information.
 *
 * No longer the create wizard with an id attached. Editing a product is three
 * separate pages with three separate permissions (see `ProductNav`), and this
 * is the first: title, description, category, thumbnail, gallery, slug,
 * keywords. Markets, prices and stock each live on their own route.
 */
export default function ProductInformationRoute() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);

  // A non-numeric id is a bad URL, not a missing product: answering it with a
  // fetch would turn a typo into a server round trip and a generic error.
  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState code={404} />;
  }
  return <InformationPage productId={id} />;
}
