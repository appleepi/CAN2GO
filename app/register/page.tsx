import type { Metadata } from "next";
import Link from "next/link";
import { AuthLayout, textLinkClass } from "@/components/auth/auth-layout";
import { RegisterForm } from "@/components/auth/register-form";
import { CustomerPage } from "@/components/shell/customer-page";
import { registerAction } from "@/lib/actions/auth";
import { safeNextPath } from "@/lib/auth/next-path";
import { isBackendConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNextPath(params.next, "") : "";
  const unavailable = !isBackendConfigured();
  return (
    <CustomerPage>
      <AuthLayout
        title="Create an account"
        intro="You need an account to order ahead. Browsing the menu doesn't."
        unavailable={unavailable}
        footer={
          <>
            Already have an account?{" "}
            <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className={textLinkClass}>
              Sign in
            </Link>
          </>
        }
      >
        <RegisterForm action={registerAction} next={next || undefined} disabled={unavailable} />
      </AuthLayout>
    </CustomerPage>
  );
}
