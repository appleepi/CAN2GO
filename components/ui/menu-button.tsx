"use client";

/**
 * A button that opens a small list of links (disclosure pattern): the account
 * menu and the staff "More" menu. Closes on Escape, on a click outside and
 * when a link is chosen.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";

export type MenuLink = { label: string; href: string };

type MenuButtonProps = {
  /** accessible name of the button, e.g. "Account menu" */
  label: string;
  /** what the button shows (an icon, maybe with a word) */
  children: ReactNode;
  links: MenuLink[];
  /** optional text at the top of the panel, e.g. the signed-in name */
  heading?: string;
  /** optional content under the links, e.g. the "Sign out" form */
  footer?: ReactNode;
  /** open upwards (bottom navigation) instead of downwards */
  placement?: "down" | "up";
  buttonClassName?: string;
  className?: string;
};

export function MenuButton({ label, children, links, heading, footer, placement = "down", buttonClassName, className }: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cx("relative", className)}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={cx("flex min-h-11 min-w-11 items-center justify-center rounded-lg", buttonClassName)}
      >
        {children}
      </button>
      <div
        id={panelId}
        hidden={!open}
        className={cx(
          "absolute right-0 z-30 w-56 rounded-xl bg-paper py-2 text-ink shadow-3 ring-1 ring-line",
          placement === "up" ? "bottom-full mb-2" : "top-full mt-2",
        )}
      >
        {heading && <p className="border-b border-line px-4 pb-2 text-sm text-muted">{heading}</p>}
        <ul>
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center px-4 font-medium hover:bg-canvas"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        {footer && <div className="mt-1 border-t border-line pt-1">{footer}</div>}
      </div>
    </div>
  );
}
