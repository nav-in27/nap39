import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { appShellData } from "@/lib/mock";

export const metadata: Metadata = {
  title: "Log In — nap39",
  description:
    "Log in to continue your nap39 study journey, adaptive schedules, and active recall sessions.",
};

export default function LoginPage() {
  return (
    <AuthForm
      mode="login"
      brandName={appShellData.brandName}
      brandSubtitle={appShellData.brandSubtitle}
    />
  );
}
