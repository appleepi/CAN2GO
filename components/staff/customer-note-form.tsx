"use client";
/** The staff-only note on a customer (§5.1). Customers never see it. A blank note removes it. */
import { useActionState } from "react";
import { FormMessage } from "@/components/auth/auth-layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextArea } from "@/components/ui/text-area";
import { IDLE, type FormAction } from "@/lib/forms";

type Props = { action: FormAction; customerId: string; note: string | null; updatedLine?: string };

export function CustomerNoteForm({ action, customerId, note, updatedLine }: Props) {
  const [state, formAction] = useActionState(action, IDLE);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  return (
    <form action={formAction} noValidate className="space-y-4">
      <FormMessage status={state.status} message={state.message} />
      <input type="hidden" name="customerId" value={customerId} />
      <TextArea
        label="Staff note"
        name="note"
        rows={3}
        maxLength={1000}
        hint={updatedLine ?? "Only staff see this. For example: pays on Fridays, no peanuts."}
        defaultValue={v.note ?? note ?? ""}
        error={state.fieldErrors?.note}
      />
      <SubmitButton variant="secondary" pendingLabel="Saving…">
        Save note
      </SubmitButton>
    </form>
  );
}
