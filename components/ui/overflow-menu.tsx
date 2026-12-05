"use client";
/**
 * A "more actions" button (⋯) with a short list of actions or links
 * (disclosure pattern, like MenuButton): closes on Escape, on a click outside
 * and when an item is chosen.
 */
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { cx } from "@/lib/cx";

export type OverflowItem =
  | { label: string; href: string; tone?: "danger" }
  | { label: string; onSelect: () => void; tone?: "danger" };

export function OverflowMenu({ label, items, className }: { label: string; items: OverflowItem[]; className?: string }) {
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

  const itemClass = (tone?: "danger") =>
    cx("flex min-h-11 w-full items-center px-4 text-left font-medium hover:bg-canvas", tone === "danger" && "text-chili");

  return (
    <div ref={rootRef} className={cx("relative", className)}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="flex size-11 items-center justify-center rounded-lg text-ink ring-1 ring-inset ring-line-strong hover:bg-canvas"
      >
        <Ellipsis aria-hidden className="size-5" />
      </button>
      <div id={panelId} hidden={!open} className="absolute right-0 bottom-full z-30 mb-2 w-52 rounded-xl bg-paper py-2 text-ink shadow-3 ring-1 ring-line">
        <ul>
          {items.map((item) => (
            <li key={item.label}>
              {"href" in item ? (
                <Link href={item.href} onClick={() => setOpen(false)} className={itemClass(item.tone)}>
                  {item.label}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={itemClass(item.tone)}
                >
                  {item.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
