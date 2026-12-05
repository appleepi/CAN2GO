import { useId, type ComponentProps } from "react";
import { cx } from "@/lib/cx";

type Props = ComponentProps<"textarea"> & { label: string; hint?: string; error?: string };

/** A labelled textarea with an optional hint and error (same look as TextField). */
export function TextArea({ label, hint, error, id, className, ...props }: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className}>
      <label htmlFor={inputId} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="mt-0.5 text-sm text-muted">
          {hint}
        </p>
      )}
      <textarea
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cx(
          "mt-1.5 block w-full rounded-lg bg-paper px-3 py-2.5 text-base text-ink ring-1 ring-inset",
          "placeholder:text-muted disabled:bg-canvas disabled:text-muted",
          error ? "ring-2 ring-chili" : "ring-line-strong",
        )}
        {...props}
      />
      {error && (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-chili">
          {error}
        </p>
      )}
    </div>
  );
}
