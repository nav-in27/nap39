import { AuthForm } from "@/components/auth/auth-form";
import { appShellData } from "@/lib/mock";

export default function LoginPage() {
  return (
    <AuthForm
      mode="login"
      brandName={appShellData.brandName}
      brandSubtitle={appShellData.brandSubtitle}
    />
  );
}
