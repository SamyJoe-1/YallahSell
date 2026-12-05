"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PlatformForm } from "@/components/custom-platform/PlatformForm";
import { SecretDialog } from "@/components/api-access/dialogs";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { generateAndCopy } from "@/lib/generateAndCopy";
import { generateApiKey } from "@/lib/api/apiAccess";
import { loadHubRows } from "@/lib/api/apiAccessHub";

const BASE = "/website-integration/api-access";

/** Add ONE integration: the store and the merchant's API key are created together. */
export default function NewIntegrationPage() {
  const router = useAppRouter();
  const [secret, setSecret] = React.useState<string | null>(null);
  const [next, setNext] = React.useState(BASE);

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={BASE} className="mb-2 inline-flex items-center gap-1 text-sm text-[var(--text-body)] hover:underline">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> API Access
      </Link>
      <PlatformForm
        platform={null}
        onClose={() => router.push(BASE)}
        onSaved={async (p) => {
          const dest = `${BASE}/s${p.id}`;
          try {
            const has = (await loadHubRows()).some((r) => r.merchantId === p.marketerId && r.apiKey);
            if (p.marketerId && !has) {
              setNext(dest);
              setSecret(await generateAndCopy(generateApiKey(p.marketerId), (k) => k));
              return;
            }
          } catch {
            /* key can be generated later from Manage */
          }
          router.push(dest);
        }}
        onDeleted={() => router.push(BASE)}
      />
      <SecretDialog
        secret={secret}
        onClose={() => {
          setSecret(null);
          router.push(next);
        }}
      />
    </div>
  );
}
