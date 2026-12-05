"use client";
/** Sign in with email and password (§5.1). Errors are generic on purpose (§12). */
import Link from "next/link";
import { useActionState } from "react";
import { FormMessage, textLinkClass } from "@/components/auth/auth-layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/text-field";
import { IDLE, type FormAction, type FormState } from "@/lib/forms";

type Props = {
  action: FormAction;
  /** where to go after signing in (checked again on the server) */
  next?: string;
  disabled?: boolean;
  initialState?: FormState;
};

export function LoginForm({ action, next, disabled, initialState = IDLE }: Props) {
  const [state, formAction] = useActionState(action, initialState);
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  return (
    <form action={formAction} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <fieldset disabled={disabled} className="space-y-5">
        {next && <input type="hidden" name="next" value={next} />}
        <TextField label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} error={e.email} />
        <div>
          <TextField label="Password" name="password" type="password" autoComplete="current-password" required error={e.password} />
          <p className="mt-1 text-right">
            <Link href="/forgot-password" className={textLinkClass}>
              Forgot your password?
            </Link>
          </p>
        </div>
        <SubmitButton className="w-full" size="lg" pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </fieldset>
    </form>
  );
}
