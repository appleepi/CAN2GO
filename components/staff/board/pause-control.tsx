"use client";
/**
 * The board's Pause online ordering switch (§5.5) with an optional message
 * for the menu's status line. The same Server Action as /staff/settings
 * (setOrderingPausedAction, staff and admin; set_ordering_paused in SQL).
 */
import { useActionState, useEffect, useState } from "react";
import { FormMessage } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/text-field";
import { IDLE, type FormAction } from "@/lib/forms";

type Props = {
  paused: boolean;
  message: string | null;
  action: FormAction;
  /** fixtures: show the pause form open */
  initialOpen?: boolean;
};

export function PauseControl({ paused, message, action, initialOpen = false }: Props) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={!paused}
        onClick={() => setOpen(true)}
        data-testid="pause-switch"
        className="flex min-h-11 items-center gap-2.5 rounded-lg px-2 font-semibold hover:bg-canvas"
      >
        <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${paused ? "bg-line-strong" : "bg-leaf"}`}>
          <span className={`absolute top-1 size-5 rounded-full bg-white shadow-1 transition-[left] ${paused ? "left-1" : "left-6"}`} />
        </span>
        {/* phones: "Ordering on", so the board's controls fit on one or two rows */}
        <span>
          <span className="max-sm:sr-only">Online ordering</span>
          <span className="sm:hidden">Ordering</span> {paused ? "paused" : "on"}
        </span>
      </button>
      {open && <PauseDialog paused={paused} message={message} action={action} onClose={() => setOpen(false)} />}
    </>
  );
}

function PauseDialog({ paused, message, action, onClose }: Omit<Props, "initialOpen"> & { onClose: () => void }) {
  const [state, formAction] = useActionState(action, IDLE);
  const [text, setText] = useState(message ?? "");

  // saved: close (the page refreshes with the new state)
  useEffect(() => {
    if (state.status === "success") onClose();
  }, [state.status, onClose]);

  return (
    <Dialog
      title={paused ? "Resume online ordering?" : "Pause online ordering?"}
      description={
        paused
          ? "Customers can place orders again during opening hours."
          : "Customers can still see the menu, but can't place orders until you resume. Orders already placed stay on the board."
      }
      onClose={onClose}
      testId="pause-dialog"
    >
      <form action={formAction} noValidate className="space-y-4">
        <FormMessage status={state.status} message={state.message} />
        <input type="hidden" name="paused" value={String(!paused)} />
        {!paused && (
          <div>
            <TextField
              label="Message for customers (optional)"
              name="message"
              maxLength={120}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. The kitchen is catching up. Back at 12:30 PM."
              error={state.fieldErrors?.message}
            />
            <p className="mt-1 text-right text-sm text-muted tabular-nums">{text.length}/120</p>
          </div>
        )}
        {paused && message && <p className="text-sm text-muted">Message shown now: &ldquo;{message}&rdquo;</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <SubmitButton variant={paused ? "primary" : "danger"} pendingLabel="Saving…">
            {paused ? "Resume online ordering" : "Pause online ordering"}
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}
