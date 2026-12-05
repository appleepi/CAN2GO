"use client";
/** A submit button that disables itself and says what is happening while the form is sent. */
import { useFormStatus } from "react-dom";
import { Button, type ButtonVariant } from "@/components/ui/button";

type Props = {
  children: string;
  /** e.g. "Signing in…" */
  pendingLabel: string;
  variant?: ButtonVariant;
  size?: "md" | "lg";
  className?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
};

export function SubmitButton({ children, pendingLabel, disabled, ...props }: Props) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || disabled} aria-disabled={pending || disabled} {...props}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
