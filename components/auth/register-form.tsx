"use client";
/**
 * Create an account (§5.1): full name, email, password, "I am a…", optional
 * mobile and student number (students only), and the required privacy
 * consent. The database refuses a sign-up without consent too (§12).
 */
import Link from "next/link";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/auth/auth-layout";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/text-field";
import { IDLE, type FormAction, type FormState } from "@/lib/forms";
import { CUSTOMER_TYPE_LABEL, CUSTOMER_TYPES, type CustomerType } from "@/lib/validation/accounts";
import { cx } from "@/lib/cx";

type Props = {
  action: FormAction;
  next?: string;
  disabled?: boolean;
  initialState?: FormState;
};

function isCustomerType(value: string | undefined): value is CustomerType {
  return (CUSTOMER_TYPES as readonly string[]).includes(value ?? "");
}

export function RegisterForm({ action, next, disabled, initialState = IDLE }: Props) {
  const [state, formAction] = useActionState(action, initialState);
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const [type, setType] = useState<CustomerType | "">(isCustomerType(v.customerType) ? v.customerType : "");

  // Email confirmation is on: the account exists, the link is in their inbox.
  if (state.status === "success") return <FormMessage status="success" message={state.message} />;

  return (
    <form action={formAction} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <fieldset disabled={disabled} className="space-y-5">
        {next && <input type="hidden" name="next" value={next} />}
        <TextField label="Full name" name="fullName" autoComplete="name" required defaultValue={v.fullName} error={e.fullName} />
        <TextField label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} error={e.email} />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters."
          error={e.password}
        />

        <fieldset aria-describedby={e.customerType ? "customer-type-error" : undefined}>
          <legend className="text-sm font-semibold text-ink">I am a…</legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {CUSTOMER_TYPES.map((t) => (
              <label
                key={t}
                className={cx(
                  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 ring-1 ring-inset",
                  type === t ? "bg-paper ring-2 ring-ink" : "bg-paper ring-line-strong",
                  e.customerType && type === "" && "ring-2 ring-chili",
                )}
              >
                <input
                  type="radio"
                  name="customerType"
                  value={t}
                  checked={type === t}
                  onChange={() => setType(t)}
                  className="size-4 accent-ink"
                />
                <span className="font-medium">{CUSTOMER_TYPE_LABEL[t]}</span>
              </label>
            ))}
          </div>
          {e.customerType && (
            <p id="customer-type-error" className="mt-1.5 text-sm font-medium text-chili">
              {e.customerType}
            </p>
          )}
        </fieldset>

        <TextField
          label="Mobile number (optional)"
          name="mobile"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0917 000 0000"
          hint="Only if you want the canteen to be able to call you."
          defaultValue={v.mobile}
          error={e.mobile}
        />
        {type === "student" && (
          <TextField
            label="Student number (optional)"
            name="studentNo"
            autoComplete="off"
            hint="As on your school ID. It helps the staff find your record."
            defaultValue={v.studentNo}
            error={e.studentNo}
          />
        )}

        <CheckboxField
          name="consent"
          required
          defaultChecked={v.consent === "on"}
          error={e.consent}
          label={
            <>
              I have read the{" "}
              <Link href="/privacy" target="_blank" className="font-semibold text-red-deep underline underline-offset-2">
                privacy notice
              </Link>{" "}
              and agree that the canteen may use these details to take and record my orders.
            </>
          }
        />
        <SubmitButton className="w-full" size="lg" pendingLabel="Creating your account…">
          Create account
        </SubmitButton>
      </fieldset>
    </form>
  );
}
