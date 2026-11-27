import type { Metadata } from "next";
import { AuthShell } from "@/components/brand/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { agencyLogoHref, fetchAgencyBranding } from "@/lib/api/agency";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function BrandedLoginPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const branding = await fetchAgencyBranding(code);
  const brand = branding
    ? { name: branding.name, logoUrl: agencyLogoHref(branding.logoUrl) }
    : null;
  return (
    <AuthShell brand={brand}>
      <LoginForm codeSuffix={branding ? `/${encodeURIComponent(code)}` : ""} />
    </AuthShell>
  );
}
