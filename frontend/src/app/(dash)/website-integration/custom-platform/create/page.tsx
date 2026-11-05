"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PlatformForm } from "@/components/custom-platform/PlatformForm";
import { useAppRouter } from "@/components/navigation/NavigationLoader";

const BASE = "/website-integration/custom-platform";

/** Add store — linked to its merchant right here, before any products/orders API is set up. */
export default function CreatePlatformPage() {
  const router = useAppRouter();
  return (
    <div className="mx-auto max-w-6xl">
      <Link href={BASE} className="mb-2 inline-flex items-center gap-1 text-sm text-[var(--text-body)] hover:underline">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> All stores
      </Link>
      <PlatformForm
        platform={null}
        onClose={() => router.push(BASE)}
        onSaved={(p) => router.push(`${BASE}/${p.id}/products`)}
        onDeleted={() => router.push(BASE)}
      />
    </div>
  );
}
