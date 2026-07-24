import { ProductSkeleton } from "@/components/shell/Skeletons";

/** Suspense fallback for the product detail route. */
export default function Loading() {
  return <ProductSkeleton />;
}
