"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { SkusPage } from "@/components/product/SkusPage";
import { ErrorState } from "@/components/feedback/ErrorState";

/** PART 2 — markets, countries, variants, SKUs and their prices. No stock. */
export default function ProductSkusRoute() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState code={404} />;
  }
  return <SkusPage productId={id} />;
}
