"use client";
/** Forgot password (sends the email link) and reset password (after the link) (§5.1). */
import { useActionState } from "react";
import { FormMessage } from "@/components/auth/auth-layout";
import { ButtonLink } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/text-field";
import { IDLE, type FormAction } from "@/lib/forms";

type Props = { action: FormAction; disabled?: boolean };

export function ForgotPasswordForm({ action, disabled }: Props) {
  const [state, formAction] = useActionState(action, IDLE);
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  if (state.status === "success") return <FormMessage status="success" message={state.message} />;
  return (
    <form action={formAction} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <fieldset disabled={disabled} className="space-y-5">
        <TextField label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} error={e.email} />
        <SubmitButton className="w-full" size="lg" pendingLabel="Sending the link…">
          Send the link
        </SubmitButton>
      </fieldset>
    </form>
  );
}

export function ResetPasswordForm({ action, disabled }: Props) {
  const [state, formAction] = useActionState(action, IDLE);
  const e = state.fieldErrors ?? {};
  if (state.status === "success") {
    return (
      <div className="space-y-5">
        <FormMessage status="success" message={state.message} />
        <ButtonLink href="/" className="w-full" size="lg">
          Go to the menu
        </ButtonLink>
      </div>
    );
  }
  return (
    <form action={formAction} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <fieldset disabled={disabled} className="space-y-5">
        <TextField
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters."
          error={e.password}
        />
        <TextField
          label="New password again"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          error={e.confirmPassword}
        />
        <SubmitButton className="w-full" size="lg" pendingLabel="Saving…">
          Save the new password
        </SubmitButton>
      </fieldset>
    </form>
  );
}
