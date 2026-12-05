/**
 * The top of the menu (D-106, D-108): the page title on the menu board, the
 * cafe's slat wall stained dark behind it, continuing the ink header and the
 * status line. The customer's orders in progress (pinned tickets) sit on the
 * board too, so the stub-yellow ticket is the first thing they see. The search
 * box below straddles the board's bottom edge (MenuBoard). A strip of bare
 * wood slats edges the top of the board, and "menu" is lettered in the logo's
 * red (4.47:1 on ink; large text only).
 */
import type { ReactNode } from "react";

export function MenuHero({ children }: { children?: ReactNode }) {
  return (
    <div className="board slat-wall" data-testid="menu-hero">
      <div className="mx-auto max-w-3xl px-4 pt-5 pb-12 sm:pt-7 sm:pb-14">
        <h1 className="font-display text-[clamp(3.25rem,15vw,5rem)] leading-[0.9] font-extrabold">
          Today&apos;s <span className="text-red">menu</span>
        </h1>
        <p className="mt-3 text-white/75">Choose now, then collect it with your pickup number.</p>
        {children}
      </div>
    </div>
  );
}
