"use client";

import { PlatformForm } from "@/components/custom-platform/PlatformForm";
import { usePlatform } from "@/components/custom-platform/PlatformContext";
import { useAppRouter } from "@/components/navigation/NavigationLoader";

const BASE = "/website-integration/custom-platform";

export default function EditPlatformPage() {
  const { platform, reload } = usePlatform();
  const router = useAppRouter();
  return (
    <PlatformForm
      key={platform.id}
      platform={platform}
      onClose={() => router.push(`${BASE}/${platform.id}/products`)}
      onSaved={() => reload()}
      onDeleted={() => router.push(BASE)}
    />
  );
}
