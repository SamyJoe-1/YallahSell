"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { SkuStockPage } from "@/components/product/SkuStockPage";
import { ErrorState } from "@/components/feedback/ErrorState";

/** PART 3 (detail) — one SKU's editable stock and its movement log. */
export default function SkuStockRoute() {
  const params = useParams<{ id: string; skuId: string }>();
  const id = Number(params?.id);
  const skuId = params?.skuId ?? "";

  // SKU ids are BIGINT and arrive as strings — validated as digits rather than
  // parsed to a Number, which would quietly lose precision past 2^53.
  if (!Number.isInteger(id) || id <= 0 || !/^\d+$/.test(skuId)) {
    return <ErrorState code={404} />;
  }
  return <SkuStockPage productId={id} skuId={skuId} />;
}
