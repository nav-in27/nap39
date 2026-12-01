import { AuthForm } from "@/components/auth/auth-form";
import { appShellData } from "@/lib/mock";

export default function SignupPage() {
  return (
    <AuthForm
      mode="signup"
      brandName={appShellData.brandName}
      brandSubtitle={appShellData.brandSubtitle}
    />
  );
}
