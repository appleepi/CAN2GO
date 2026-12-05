/** A message box above a form or on a page: an icon and plain words (§11). */
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export type NoticeTone = "info" | "success" | "error";

const TONE = {
  info: { icon: Info, className: "bg-paper text-ink ring-line" },
  success: { icon: CircleCheck, className: "bg-leaf-tint text-leaf ring-leaf/20" },
  error: { icon: CircleAlert, className: "bg-chili-tint text-chili ring-chili/20" },
} as const;

export function Notice({ tone = "info", children, className }: { tone?: NoticeTone; children: ReactNode; className?: string }) {
  const { icon: Icon, className: colours } = TONE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx("flex gap-2.5 rounded-lg px-4 py-3 ring-1 ring-inset", colours, className)}
    >
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 font-medium">{children}</div>
    </div>
  );
}
