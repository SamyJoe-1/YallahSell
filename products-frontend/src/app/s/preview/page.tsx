import type { Metadata } from "next";
import { StorePreview } from "@/components/store/StorePreview";
import { storePreviewOrigins } from "@/lib/store.preview";

/**
 * 088 — `/s/preview`: the frame the dashboard's store editor draws its live
 * preview in. Static shell; every byte of store content arrives from the
 * editor over postMessage (see `StorePreview`). Never indexed, never linked.
 * The slug `preview` is reserved on the API so no store can claim this path.
 */
export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false },
};

export default function StorePreviewPage() {
  return <StorePreview allowedOrigins={storePreviewOrigins()} />;
}
