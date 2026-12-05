/** The friendly state when the menu can't be loaded (§5.2 Exceptions). */
import { CloudOff } from "lucide-react";
import { TryAgainButton } from "./try-again-button";

export function MenuLoadError() {
  return (
    <div data-testid="menu-error" className="rounded-xl bg-paper px-5 py-8 text-center shadow-1 ring-1 ring-line">
      <CloudOff aria-hidden className="mx-auto size-8 text-muted" />
      <p className="mx-auto mt-3 max-w-prose text-lg text-ink">
        <strong className="font-semibold">The menu didn&apos;t load.</strong> Check your connection, then try again.
      </p>
      <div className="mt-5">
        <TryAgainButton />
      </div>
    </div>
  );
}
