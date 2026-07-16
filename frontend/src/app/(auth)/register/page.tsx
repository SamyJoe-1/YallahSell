import type { Metadata } from "next";
import { AuthShell } from "@/components/brand/AuthShell";
import { RegisterWizard } from "@/components/auth/RegisterWizard";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your Clickshare account in a few steps.",
};

export default function RegisterPage() {
  return (
    <AuthShell>
      <RegisterWizard />
    </AuthShell>
  );
}
