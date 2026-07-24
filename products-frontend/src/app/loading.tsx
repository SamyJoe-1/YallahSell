import { HomeSkeleton } from "@/components/shell/Skeletons";

/** Suspense fallback for the home route (and the root default). */
export default function Loading() {
  return <HomeSkeleton />;
}
