import { ListingSkeleton } from "@/components/shell/Skeletons";

/** Suspense fallback — these routes render the same listing shape as /all-products. */
export default function Loading() {
  return <ListingSkeleton />;
}
