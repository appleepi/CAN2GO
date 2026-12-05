"use client";
/** Opens the browser's print dialog (the receipt's print styles take over). */
import { Printer } from "lucide-react";
import { Button, type ButtonVariant } from "@/components/ui/button";

/** Primary on the receipt (its only action); secondary on a report, where Show is the main action. */
export function PrintButton({ variant = "primary" }: { variant?: ButtonVariant }) {
  return (
    <Button variant={variant} onClick={() => window.print()}>
      <Printer aria-hidden className="size-5" />
      Print
    </Button>
  );
}
