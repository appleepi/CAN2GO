"use client";
/**
 * A modal dialog on the native <dialog> element (as the dish sheet, D-36):
 * showModal() keeps focus inside, Escape and the backdrop close it, and the
 * page behind is inert. It opens when it mounts; the parent unmounts it in
 * onClose. A bottom sheet on phones, centred (or a side drawer) on wider
 * screens.
 */
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "@/lib/cx";

type Props = {
  title: ReactNode;
  /** a line under the title */
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** "center": a centred card; "drawer": a panel on the right from md up */
  placement?: "center" | "drawer";
  testId?: string;
};

export function Dialog({ title, description, onClose, children, placement = "center", testId }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      data-testid={testId}
      onClose={onClose}
      onClick={(e) => {
        // a click on the backdrop (the dialog element itself, outside the panel) closes it
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      className={cx(
        "m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-paper p-0 text-ink shadow-4 backdrop:bg-ink/50",
        placement === "drawer"
          ? "md:mt-0 md:mr-0 md:ml-auto md:h-dvh md:max-h-dvh md:w-[26rem] md:rounded-none md:rounded-l-2xl"
          : "sm:m-auto sm:max-w-md sm:rounded-2xl",
      )}
    >
      <div className="relative p-4 pb-5 sm:p-5">
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Close"
          className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full text-ink hover:bg-canvas"
        >
          <X aria-hidden className="size-5" />
        </button>
        <h2 id={titleId} className="pr-12 font-display text-2xl font-extrabold">
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className="mt-1 pr-12 text-muted">
            {description}
          </p>
        )}
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}
