import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthShell } from "@/components/brand/AuthShell";
import { RegisterWizard } from "@/components/auth/RegisterWizard";
import { agencyLogoHref, fetchAgencyBranding } from "@/lib/api/agency";

/** Branded variant (127): duplicate content, so noindex. Per request (mode flag + branding). */
export const metadata: Metadata = {
  title: "Create account",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function BrandedRegisterPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const branding = await fetchAgencyBranding(code);
  if (!branding) notFound();
  const brand = { name: branding.name, logoUrl: agencyLogoHref(branding.logoUrl) };
  const mode = process.env.REGISTRATION_MODE?.trim() === "2" ? 2 : 1;
  return (
    <AuthShell brand={brand}>
      <RegisterWizard mode={mode} refCode={code} codeSuffix={`/${encodeURIComponent(code)}`} />
    </AuthShell>
  );
}
