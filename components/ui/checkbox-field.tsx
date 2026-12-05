import { useId, type ComponentProps, type ReactNode } from "react";
import { cx } from "@/lib/cx";

type Props = Omit<ComponentProps<"input">, "type"> & {
  label: ReactNode;
  error?: string;
};

/** A checkbox with its label as one 44 px tap target, and an optional error. */
export function CheckboxField({ label, error, id, className, ...props }: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = error ? `${inputId}-error` : undefined;
  return (
    <div className={className}>
      <label htmlFor={inputId} className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
        <input
          id={inputId}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          className={cx("mt-0.5 size-5 shrink-0 accent-ink", error && "outline-2 outline-chili")}
          {...props}
        />
        <span className="text-base text-ink">{label}</span>
      </label>
      {error && (
        <p id={errorId} className="mt-1 text-sm font-medium text-chili">
          {error}
        </p>
      )}
    </div>
  );
}
