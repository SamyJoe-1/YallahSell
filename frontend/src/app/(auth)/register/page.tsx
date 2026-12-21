import type { Metadata } from "next";
import { AuthShell } from "@/components/brand/AuthShell";
import { RegisterWizard } from "@/components/auth/RegisterWizard";
import { VideoPopup } from "@/components/ui/VideoPopup";
import { TUTORIAL_VIDEOS } from "@/lib/tutorial-videos";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your YallahSell account in a few steps.",
  robots: { index: false, follow: false },
};

/**
 * REGISTRATION_MODE is read per request, not at build time. Prerendering this
 * page would freeze whatever value existed inside the Docker build (where the
 * variable is not set at all), so flipping the flag would need a rebuild to
 * take effect — and worse, would silently keep showing the wrong flow. The page
 * is a form, so there is nothing to gain from static output anyway.
 */
export const dynamic = "force-dynamic";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const mode = process.env.REGISTRATION_MODE?.trim() === "2" ? 2 : 1;
  const params = await searchParams;
  const refParam = params.ref;
  const refCode = (Array.isArray(refParam) ? refParam[0] : refParam)?.trim() || undefined;
  return (
    <AuthShell>
      <VideoPopup videoId={TUTORIAL_VIDEOS.signup} onceKey="signup" />
      <RegisterWizard mode={mode} refCode={refCode} />
    </AuthShell>
  );
}
