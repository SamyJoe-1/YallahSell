import type { Metadata } from "next";
import { StoreProductPreview } from "@/components/store/StoreProductPreview";
import { storePreviewOrigins } from "@/lib/store.preview";

/**
 * `/s/preview/product` — the frame the dashboard's product editor draws its
 * store-page preview in (store NOT in landing-page mode). Static shell; the
 * store and product arrive over postMessage. Never indexed, never linked. The
 * slug `preview` is reserved on the API, so no store can claim this path.
 */
export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false },
};

export default function StoreProductPreviewPage() {
  return <StoreProductPreview allowedOrigins={storePreviewOrigins()} />;
}
