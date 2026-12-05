import type { ReactNode } from "react";

/** A titled section of a text page (/privacy, /help). */
export function ProseSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-2 space-y-3 text-ink">{children}</div>
    </section>
  );
}
