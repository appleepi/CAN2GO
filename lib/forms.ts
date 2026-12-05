/**
 * Small helpers shared by Server Actions and their forms (useActionState).
 * Every action validates with zod (§10, §12); the SQL functions check again.
 */
import type { ZodError } from "@/lib/zod";

export type FormState = {
  status: "idle" | "error" | "success";
  /** a message for the whole form */
  message?: string;
  /** the first error per field name */
  fieldErrors?: Record<string, string>;
  /** what the user typed (never passwords), to refill the form after a failed submit */
  values?: Record<string, string>;
};

export const IDLE: FormState = { status: "idle" };

/** The signature every form action has (useActionState). */
export type FormAction = (state: FormState, formData: FormData) => Promise<FormState>;

/** FormData as plain strings (files and React's internal fields are dropped). */
export function formObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}

/** The same object without passwords, safe to send back to the browser. */
export function echoValues(values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (!/password/i.test(key)) out[key] = value;
  }
  return out;
}

export function zodFieldErrors(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

/** A failed-validation state: field messages plus one line on top. */
export function invalid(error: ZodError, values: Record<string, string>): FormState {
  return {
    status: "error",
    message: "Check the highlighted fields.",
    fieldErrors: zodFieldErrors(error),
    values: echoValues(values),
  };
}

export function failed(message: string, values?: Record<string, string>): FormState {
  return { status: "error", message, values: values ? echoValues(values) : undefined };
}

export function succeeded(message: string): FormState {
  return { status: "success", message };
}
