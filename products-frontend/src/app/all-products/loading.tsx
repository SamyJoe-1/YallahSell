import { ListingSkeleton } from "@/components/shell/Skeletons";

/** Suspense fallback for the all-products listing. */
export default function Loading() {
  return <ListingSkeleton />;
}
