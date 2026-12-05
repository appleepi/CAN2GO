/**
 * Frame for the sign-in, register and password pages, phone first (§11): the
 * title and a short intro on the ink menu board that continues the header
 * (D-106; the cafe's slat wall and its wood edge, D-108), then one paper card
 * that overlaps the board's bottom edge.
 */
import type { ReactNode } from "react";
import { Notice } from "@/components/ui/notice";
import { BACKEND_UNAVAILABLE } from "@/lib/errors";

type AuthLayoutProps = {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** show the "accounts aren't available" notice (no backend configured) */
  unavailable?: boolean;
};

export function AuthLayout({ title, intro, children, footer, unavailable }: AuthLayoutProps) {
  return (
    <div className="pb-12">
      <div className="board slat-wall">
        <div className="mx-auto max-w-md px-4 pt-6 pb-16 sm:pt-10">
          <h1 className="font-display text-[clamp(2.75rem,12vw,3.5rem)] leading-[0.95] font-extrabold">{title}</h1>
          {intro && <div className="mt-3 text-white/75">{intro}</div>}
          {unavailable && (
            <Notice className="mt-5" tone="info">
              {BACKEND_UNAVAILABLE} You can still order and pay at the counter.
            </Notice>
          )}
        </div>
      </div>
      <div className="mx-auto -mt-9 max-w-md px-4">
        <div className="relative rounded-xl bg-paper p-5 shadow-3 ring-1 ring-line sm:p-6">
          {children}
        </div>
        {footer && <div className="mt-5 text-center text-muted">{footer}</div>}
      </div>
    </div>
  );
}

/** The message on top of a form for a FormState (error or success). */
export function FormMessage({ status, message }: { status: string; message?: string }) {
  if (!message || status === "idle") return null;
  return (
    <Notice tone={status === "success" ? "success" : "error"} className="mb-5">
      {message}
    </Notice>
  );
}

/** A quiet text link in the action red (red-deep, 4.81:1 on the cream), at least 44 px tall. */
export const textLinkClass =
  "inline-flex min-h-11 items-center font-semibold text-red-deep underline decoration-red-deep/40 underline-offset-4 hover:decoration-red-deep";
