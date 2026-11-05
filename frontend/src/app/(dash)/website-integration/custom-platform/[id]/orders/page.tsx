"use client";

import { WebhookPanel } from "@/components/custom-platform/WebhookPanel";
import { usePlatform } from "@/components/custom-platform/PlatformContext";

export default function OrdersPage() {
  const { platform } = usePlatform();
  return <WebhookPanel key={platform.id} platform={platform} />;
}
