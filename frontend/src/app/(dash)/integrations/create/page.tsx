import { IntegrationWizard } from "@/components/integrations/IntegrationWizard";

const TYPES = ["shopify", "easy_order", "custom", "google_sheet"] as const;

/** `?type=custom` opens the wizard straight at step 2 (platform already chosen). */
export default async function CreateIntegrationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const t = typeof sp.type === "string" ? sp.type : undefined;
  const initialType = TYPES.find((x) => x === t);
  return <IntegrationWizard initialType={initialType} />;
}
