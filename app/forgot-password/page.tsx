import type { Metadata } from "next";
import Link from "next/link";
import { AuthLayout, textLinkClass } from "@/components/auth/auth-layout";
import { ForgotPasswordForm } from "@/components/auth/password-forms";
import { CustomerPage } from "@/components/shell/customer-page";
import { forgotPasswordAction } from "@/lib/actions/auth";
import { isBackendConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Forgot your password?" };

export default function ForgotPasswordPage() {
  const unavailable = !isBackendConfigured();
  return (
    <CustomerPage>
      <AuthLayout
        title="Forgot your password?"
        intro="Enter the email you signed up with. We'll send a link to choose a new password."
        unavailable={unavailable}
        footer={
          <Link href="/login" className={textLinkClass}>
            Back to sign in
          </Link>
        }
      >
        <ForgotPasswordForm action={forgotPasswordAction} disabled={unavailable} />
      </AuthLayout>
    </CustomerPage>
  );
}
