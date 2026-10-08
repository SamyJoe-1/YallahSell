import type { Metadata } from "next";
import { AuthShell } from "@/components/brand/AuthShell";
import { CompleteProfileForm } from "@/components/auth/CompleteProfileForm";

export const metadata: Metadata = {
  title: "Complete your profile",
  // A signed-in gate, not a landing page.
  robots: { index: false, follow: false },
};

export default function CompleteProfilePage() {
  return (
    <AuthShell>
      <CompleteProfileForm />
    </AuthShell>
  );
}
