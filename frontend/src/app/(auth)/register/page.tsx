import type { Metadata } from "next";
import { AuthShell } from "@/components/brand/AuthShell";
import { RegisterWizard } from "@/components/auth/RegisterWizard";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your YallaSell account in a few steps.",
};

/**
 * REGISTRATION_MODE is read per request, not at build time. Prerendering this
 * page would freeze whatever value existed inside the Docker build (where the
 * variable is not set at all), so flipping the flag would need a rebuild to
 * take effect — and worse, would silently keep showing the wrong flow. The page
 * is a form, so there is nothing to gain from static output anyway.
 */
export const dynamic = "force-dynamic";

export default function RegisterPage() {
  const mode = process.env.REGISTRATION_MODE?.trim() === "2" ? 2 : 1;
  return (
    <AuthShell>
      <RegisterWizard mode={mode} />
    </AuthShell>
  );
}
