"use client";
/**
 * A <header> that marks itself data-scrolled once the page scrolls, so the
 * `.sticky-bar` rule in globals.css gives it a shadow only when content is
 * passing underneath (D-104). The customer and staff shells use it.
 */
import { useRef, type ComponentProps } from "react";
import { cx } from "@/lib/cx";
import { usePinned } from "@/components/ui/use-pinned";

export function StickyHeader({ className, children, ...props }: ComponentProps<"header">) {
  const ref = useRef<HTMLElement>(null);
  const scrolled = usePinned(ref, 0);
  return (
    <header ref={ref} data-scrolled={scrolled ? "" : undefined} className={cx("sticky-bar", className)} {...props}>
      {children}
    </header>
  );
}
