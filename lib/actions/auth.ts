"use server";
/**
 * Account Server Actions (§5.1): register, sign in and out, forgot and reset
 * password, edit the profile. Input is validated with zod; the database checks
 * again (the sign-up trigger refuses an account without privacy consent).
 * Without a configured backend every action answers BACKEND_UNAVAILABLE.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/next-path";
import { authLinkOrigin, SITE_URL_NOT_CONFIGURED } from "@/lib/auth/site-origin";
import { getSiteUrl } from "@/lib/env";
import { BACKEND_UNAVAILABLE, friendlyDbError } from "@/lib/errors";
import { echoValues, failed, formObject, invalid, succeeded, type FormState } from "@/lib/forms";
import { PRIVACY_NOTICE_VERSION } from "@/lib/privacy";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  loginSchema,
  profileSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/validation/accounts";

type AuthErrorLike = { code?: string; status?: number } | null;

const TOO_MANY_ATTEMPTS = "Too many attempts. Wait a few minutes, then try again.";

function rateLimited(error: AuthErrorLike) {
  return error?.status === 429 || (error?.code ?? "").startsWith("over_");
}

function emailLinkOrigin() {
  return authLinkOrigin(getSiteUrl(), process.env.NODE_ENV);
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formObject(formData);
  const parsed = registerSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE, values);
  const origin = emailLinkOrigin();
  if (!origin) return failed(SITE_URL_NOT_CONFIGURED, values);

  const { fullName, email, password, customerType, mobile, studentNo } = parsed.data;
  const next = safeNextPath(values.next, "/");
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
      // Read by the public.handle_new_user() trigger, which refuses the
      // sign-up when privacy_consent isn't true (§12).
      data: {
        full_name: fullName,
        customer_type: customerType,
        mobile,
        student_no: studentNo,
        privacy_consent: true,
        privacy_notice_version: PRIVACY_NOTICE_VERSION,
      },
    },
  });

  if (error) {
    if (rateLimited(error)) return failed(TOO_MANY_ATTEMPTS, values);
    if (error.code === "weak_password") {
      return { ...invalidField("password", "Choose a stronger password: longer, or mix words and numbers."), values: echoValues(values) };
    }
    return failed("We couldn't create the account. If you already have one, sign in or reset your password.", values);
  }

  // Email confirmation off: Supabase signs the new user in straight away.
  if (data.session) redirect(next);

  // Email confirmation on: nothing more to do here until they open the link.
  return succeeded(`Check your email to finish signing up. We sent a link to ${email}.`);
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formObject(formData);
  const parsed = loginSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE, values);

  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (rateLimited(error)) return failed(TOO_MANY_ATTEMPTS, values);
    // Supabase only says this after the password was right, so it gives nothing away.
    if (error?.code === "email_not_confirmed") {
      return failed("Confirm your email first: open the link we sent when you signed up.", values);
    }
    // Generic on purpose (§12): never say which part was wrong.
    return failed("Email or password is wrong.", values);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", data.user.id)
    .maybeSingle<{ role: string; is_active: boolean }>();
  if (!profile?.is_active) {
    await supabase.auth.signOut();
    return failed("This account was deactivated. Ask the canteen owner to check it.", values);
  }
  const isStaff = profile.role === "staff" || profile.role === "admin";
  redirect(safeNextPath(values.next, isStaff ? "/staff" : "/"));
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  try {
    await supabase?.auth.signOut();
  } catch {
    // signed out locally anyway: the cookies are cleared
  }
  redirect("/");
}

export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formObject(formData);
  const parsed = forgotPasswordSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE, values);
  const origin = emailLinkOrigin();
  if (!origin) return failed(SITE_URL_NOT_CONFIGURED, values);

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });
  if (rateLimited(error)) return failed(TOO_MANY_ATTEMPTS, values);

  // The same answer whether or not the account exists (no account probing).
  return succeeded("If an account uses that email, we sent it a link to choose a new password. Check your inbox and spam folder.");
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formObject(formData);
  const parsed = resetPasswordSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE);

  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return failed("This reset link has expired or was already used. Ask for a new one.");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return invalidField("password", "Choose a password different from your old one.");
    if (error.code === "weak_password") return invalidField("password", "Choose a stronger password: longer, or mix words and numbers.");
    return failed("We couldn't change the password. Ask for a new reset link and try again.");
  }
  return succeeded("Password changed. You're signed in.");
}

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formObject(formData);
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE, values);

  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return failed("Your session has ended. Sign in again.", values);

  // Name, mobile and student number only; the email, role and status can't be
  // changed here (the RPC and the column grants enforce it).
  const { error } = await supabase.rpc("update_my_profile", {
    p_full_name: parsed.data.fullName,
    p_mobile: parsed.data.mobile,
    p_student_no: parsed.data.studentNo,
  });
  if (error) return failed(friendlyDbError(error), values);

  refresh();
  return succeeded("Profile saved.");
}

function invalidField(field: string, message: string): FormState {
  return { status: "error", message: "Check the highlighted fields.", fieldErrors: { [field]: message } };
}
