"use client";
/** A quantity stepper: − n +, 44 px buttons, kept between min and max. */
import { Minus, Plus } from "lucide-react";

type Props = {
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
  /** e.g. "Quantity of Turon" */
  label: string;
  disabled?: boolean;
};

export function QtyStepper({ value, min = 1, max, onChange, label, disabled = false }: Props) {
  const button =
    "flex size-11 items-center justify-center rounded-full ring-1 ring-line-strong ring-inset text-ink hover:bg-canvas disabled:text-line-strong disabled:hover:bg-transparent";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-1">
      <button type="button" className={button} aria-label="One less" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        <Minus aria-hidden className="size-5" />
      </button>
      <output aria-live="polite" className="min-w-10 text-center text-lg font-semibold tabular-nums">
        {value}
      </output>
      <button type="button" className={button} aria-label="One more" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Plus aria-hidden className="size-5" />
      </button>
    </div>
  );
}
