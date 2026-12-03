import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { appShellData } from "@/lib/mock";

export const metadata: Metadata = {
  title: "Sign Up — nap39",
  description:
    "Create your nap39 study account to organize syllabi, PYQ trends, and daily study schedules.",
};

export default function SignupPage() {
  return (
    <AuthForm
      mode="signup"
      brandName={appShellData.brandName}
      brandSubtitle={appShellData.brandSubtitle}
    />
  );
}
