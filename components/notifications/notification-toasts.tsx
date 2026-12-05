"use client";
/**
 * The pop-ups (§5.6) for notifications that arrive while the app is open:
 * the title, the text and a link to the order. "#047 is ready" gets the
 * stub-yellow edge of the Ready moment. They close by themselves after 10 s
 * (or with ×). A polite live region reads each one out.
 */
import { Bell, X } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { cx } from "@/lib/cx";
import { notificationHref, type AppNotification } from "@/lib/notifications/live";

const AUTO_DISMISS_MS = 10_000;

type Props = { toasts: AppNotification[]; onDismiss: (id: string) => void; autoDismiss?: boolean };

export function NotificationToasts({ toasts, onDismiss, autoDismiss = true }: Props) {
  return (
    <div
      aria-live="polite"
      data-testid="toasts"
      className="pointer-events-none fixed inset-x-3 top-3 z-50 flex flex-col items-stretch gap-2 sm:inset-x-auto sm:right-4 sm:w-96"
    >
      {toasts.map((t) => (
        <Toast key={t.id} toast={t} onDismiss={onDismiss} autoDismiss={autoDismiss} />
      ))}
    </div>
  );
}

function Toast({ toast, onDismiss, autoDismiss }: { toast: AppNotification; onDismiss: (id: string) => void; autoDismiss: boolean }) {
  useEffect(() => {
    if (!autoDismiss) return;
    const id = setTimeout(() => onDismiss(toast.id), AUTO_DISMISS_MS);
    return () => clearTimeout(id);
  }, [toast.id, onDismiss, autoDismiss]);

  const ready = toast.kind === "order_ready";
  return (
    <div
      role="status"
      data-testid="toast"
      data-kind={toast.kind}
      className={cx(
        "board-arrive pointer-events-auto flex gap-3 rounded-xl bg-paper text-ink p-4 shadow-3",
        ready ? "ring-2 ring-stub" : "ring-1 ring-line",
      )}
    >
      <span aria-hidden className={cx("flex size-9 shrink-0 items-center justify-center rounded-full", ready ? "bg-stub text-ink" : "bg-leaf-tint text-leaf")}>
        <Bell className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{toast.title}</p>
        <p className="text-sm text-muted">{toast.body}</p>
        {toast.orderCode && (
          <Link href={notificationHref(toast)} onClick={() => onDismiss(toast.id)} className="mt-1 inline-flex min-h-11 items-center font-semibold text-red-deep underline underline-offset-4">
            View order
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Close"
        className="-mt-1 -mr-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-canvas"
      >
        <X aria-hidden className="size-5" />
      </button>
    </div>
  );
}
