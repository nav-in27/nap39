import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { appShellData } from "@/lib/mock";

export const metadata: Metadata = {
  title: "Log In — MOT",
  description:
    "Log in to continue your MOT study journey, adaptive schedules, and active recall sessions.",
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
