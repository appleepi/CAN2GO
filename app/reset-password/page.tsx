import type { Metadata } from "next";
import { AuthLayout } from "@/components/auth/auth-layout";
import { ResetPasswordForm } from "@/components/auth/password-forms";
import { CustomerPage } from "@/components/shell/customer-page";
import { resetPasswordAction } from "@/lib/actions/auth";
import { isBackendConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Choose a new password" };

/** The password-reset email link lands on /auth/callback, which signs the user in and sends them here. */
export default function ResetPasswordPage() {
  const unavailable = !isBackendConfigured();
  return (
    <CustomerPage>
      <AuthLayout title="Choose a new password" intro="Use at least 8 characters." unavailable={unavailable}>
        <ResetPasswordForm action={resetPasswordAction} disabled={unavailable} />
      </AuthLayout>
    </CustomerPage>
  );
}
