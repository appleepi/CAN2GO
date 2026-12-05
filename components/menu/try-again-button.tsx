"use client";

import { RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

/** Re-runs the page's server render (router.refresh), so the menu is fetched again. */
export function TryAgainButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() => startTransition(() => router.refresh())}
    >
      <RotateCw aria-hidden className={pending ? "size-4 animate-spin" : "size-4"} />
      {pending ? "Trying again" : "Try again"}
    </Button>
  );
}
