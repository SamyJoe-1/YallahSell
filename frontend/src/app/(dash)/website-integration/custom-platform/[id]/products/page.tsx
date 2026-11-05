"use client";

import { ProductsPanel } from "@/components/custom-platform/ProductsPanel";
import { usePlatform } from "@/components/custom-platform/PlatformContext";

export default function ProductsPage() {
  const { platform } = usePlatform();
  return <ProductsPanel key={platform.id} platform={platform} />;
}
