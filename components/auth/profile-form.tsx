"use client";
/**
 * /account (§5.1): edit the full name, mobile number and (students) student
 * number. The email and the customer type are shown read-only.
 */
import { useActionState } from "react";
import { FormMessage } from "@/components/auth/auth-layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/text-field";
import type { MyAccount } from "@/lib/data/types";
import { IDLE, type FormAction } from "@/lib/forms";
import { formatPhMobile } from "@/lib/phone";
import { CUSTOMER_TYPE_LABEL } from "@/lib/validation/accounts";

type Props = { action: FormAction; account: MyAccount; disabled?: boolean };

export function ProfileForm({ action, account, disabled }: Props) {
  const [state, formAction] = useActionState(action, IDLE);
  // after a failed save, show what was typed; otherwise the saved record
  const v = state.status === "error" ? (state.values ?? {}) : {};
  const e = state.fieldErrors ?? {};
  return (
    <form action={formAction} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <fieldset disabled={disabled} className="space-y-5">
        <TextField label="Email" value={account.email} readOnly disabled hint="This is how you sign in. It can't be changed here." />
        <TextField label="I am a…" value={CUSTOMER_TYPE_LABEL[account.customerType]} readOnly disabled />
        <TextField
          label="Full name"
          name="fullName"
          autoComplete="name"
          required
          defaultValue={v.fullName ?? account.fullName}
          error={e.fullName}
        />
        <TextField
          label="Mobile number (optional)"
          name="mobile"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0917 000 0000"
          defaultValue={v.mobile ?? formatPhMobile(account.mobile)}
          error={e.mobile}
        />
        {account.customerType === "student" && (
          <TextField
            label="Student number (optional)"
            name="studentNo"
            autoComplete="off"
            hint="As on your school ID."
            defaultValue={v.studentNo ?? account.studentNo ?? ""}
            error={e.studentNo}
          />
        )}
        <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
      </fieldset>
    </form>
  );
}
