import type { Metadata } from "next";
import Link from "next/link";
import { AuthLayout, textLinkClass } from "@/components/auth/auth-layout";
import { LoginForm } from "@/components/auth/login-form";
import { CustomerPage } from "@/components/shell/customer-page";
import { signInAction } from "@/lib/actions/auth";
import { safeNextPath } from "@/lib/auth/next-path";
import { isBackendConfigured } from "@/lib/env";
import type { FormState } from "@/lib/forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNextPath(params.next, "") : "";
  const initialState: FormState | undefined =
    params.error === "link"
      ? { status: "error", message: "That link has expired or was already used. Sign in, or ask for a new link." }
      : undefined;
  const unavailable = !isBackendConfigured();
  const registerHref = next ? `/register?next=${encodeURIComponent(next)}` : "/register";

  return (
    <CustomerPage>
      <AuthLayout
        title="Sign in"
        intro="Sign in to order ahead and follow your order. Canteen staff sign in here too."
        unavailable={unavailable}
        footer={
          <>
            First time ordering ahead?{" "}
            <Link href={registerHref} className={textLinkClass}>
              Create an account
            </Link>
          </>
        }
      >
        <LoginForm action={signInAction} next={next || undefined} disabled={unavailable} initialState={initialState} />
      </AuthLayout>
    </CustomerPage>
  );
}
