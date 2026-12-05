import Link from "next/link";
import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-secondary";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-red-deep text-white shadow-press hover:bg-red-deeper active:bg-red-deeper active:shadow-none",
  secondary: "bg-paper text-ink shadow-1 ring-1 ring-line-strong ring-inset hover:bg-canvas active:shadow-none",
  ghost: "text-red-deep hover:bg-chili-tint",
  danger: "bg-chili text-white shadow-press hover:brightness-90 active:shadow-none",
  // a quieter destructive action (e.g. Deactivate): chili words on white
  "danger-secondary": "bg-paper text-chili shadow-1 ring-1 ring-chili/50 ring-inset hover:bg-chili-tint active:shadow-none",
};

/**
 * Buttons are at least 44 px tall (§11 tap targets). Filled buttons have a
 * light top edge and a short contact shadow; pressing one drops the shadow and
 * moves it down 1 px (no movement with reduced motion). D-104.
 */
export function buttonClass(variant: ButtonVariant = "primary", size: "md" | "lg" = "md", className?: string) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-[color,background-color,box-shadow,transform] motion-safe:active:translate-y-px",
    "disabled:cursor-not-allowed disabled:bg-muted-tint disabled:text-muted disabled:shadow-none disabled:ring-0 disabled:active:translate-y-0",
    size === "lg" ? "min-h-12 px-5 text-lg" : "min-h-11 px-4 text-base",
    VARIANTS[variant],
    className,
  );
}

type ButtonProps = ComponentProps<"button"> & { variant?: ButtonVariant; size?: "md" | "lg" };

export function Button({ variant, size, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

type ButtonLinkProps = ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: "md" | "lg" };

export function ButtonLink({ variant, size, className, ...props }: ButtonLinkProps) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
