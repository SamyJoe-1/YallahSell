"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { StockPage } from "@/components/product/StockPage";
import { ErrorState } from "@/components/feedback/ErrorState";

/** PART 3 (list) — every SKU of this product and the units it holds. */
export default function ProductStockRoute() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState code={404} />;
  }
  return <StockPage productId={id} />;
}
