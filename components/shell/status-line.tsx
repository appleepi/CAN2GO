/**
 * The canteen status line (§5.2): open, closed or paused. In the shell it sits
 * on the ink board under the header (D-106), so its default tone is "board":
 * white words with a stub-yellow icon when open or paused. `tone="light"` is
 * for a light surface (the /dev/ui gallery).
 */
import { CircleDot, CirclePause, Moon } from "lucide-react";
import { cx } from "@/lib/cx";

export type CanteenStatusLine =
  | { kind: "open"; until: string }
  /** opensAt: "Monday at 7:00 AM", or null when no opening day is set */
  | { kind: "closed"; opensAt: string | null }
  | { kind: "paused"; message: string | null };

const TONES = {
  board: { open: "text-white", openIcon: "text-stub", closed: "text-white/75", paused: "text-white", pausedIcon: "text-stub" },
  light: { open: "text-leaf", openIcon: "", closed: "text-muted", paused: "text-amber", pausedIcon: "" },
} as const;

export function StatusLine({ status, tone = "board" }: { status: CanteenStatusLine; tone?: keyof typeof TONES }) {
  const t = TONES[tone];
  if (status.kind === "open") {
    return (
      <p data-testid="status-line" data-state="open" className={cx("flex items-center gap-2 font-semibold", t.open)}>
        <CircleDot aria-hidden className={cx("size-4 shrink-0", t.openIcon)} />
        Open until {status.until}
      </p>
    );
  }
  if (status.kind === "closed") {
    return (
      <p data-testid="status-line" data-state="closed" className={cx("flex items-center gap-2 font-semibold", t.closed)}>
        <Moon aria-hidden className="size-4 shrink-0" />
        {status.opensAt ? `Closed. Opens ${status.opensAt}` : "Closed."}
      </p>
    );
  }
  return (
    <p data-testid="status-line" data-state="paused" className={cx("flex items-start gap-2 font-semibold", t.paused)}>
      <CirclePause aria-hidden className={cx("mt-1 size-4 shrink-0", t.pausedIcon)} />
      <span>{status.message ? `Online ordering is paused: ${status.message}` : "Online ordering is paused."}</span>
    </p>
  );
}
