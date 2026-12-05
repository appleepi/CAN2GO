"use client";
/**
 * /staff/data (admin only, plan §6): how much demo data is in the database,
 * and Clear demo data with a typed confirmation (CLEAR). The Server Action
 * re-checks the role and calls clear_demo_data(), which deletes only demo rows
 * (plus any ledger entry recorded on a demo order or for a demo customer) and
 * keeps demo dishes, categories and customers that real orders use (D-88,
 * D-102).
 */
import { useActionState, useState } from "react";
import { Notice } from "@/components/ui/notice";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/text-field";
import type { DemoCounts } from "@/lib/data/admin";
import { IDLE, type FormAction, type FormState } from "@/lib/forms";
import { CLEAR_DEMO_WORD } from "@/lib/validation/admin";

const ROWS: { key: keyof DemoCounts; one: string; many: string }[] = [
  { key: "dishes", one: "Dish", many: "Dishes" },
  { key: "categories", one: "Category", many: "Categories" },
  { key: "customers", one: "Customer (no sign-in)", many: "Customers (no sign-in)" },
  { key: "creditAccounts", one: "Credit account", many: "Credit accounts" },
  { key: "orders", one: "Order", many: "Orders" },
  { key: "payments", one: "Ledger entry", many: "Ledger entries" },
];

type Props = {
  counts: DemoCounts | null;
  action: FormAction;
};

export function DemoDataView({ counts, action }: Props) {
  // the button stays off until the word is typed exactly (the action checks it again)
  const [typed, setTyped] = useState("");
  const [state, formAction] = useActionState(async (prev: FormState, data: FormData) => {
    const next = await action(prev, data);
    if (next.status === "success") setTyped("");
    return next;
  }, IDLE);
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section aria-labelledby="demo-now" className="rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="demo-now" className="text-lg font-semibold">
          Demo data now
        </h2>
        {counts ? (
          total === 0 ? (
            <p className="mt-2 text-muted">There is no demo data. Everything in the system is real.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line" data-testid="demo-counts">
              {ROWS.map((r) => (
                <li key={r.key} className="flex items-baseline justify-between gap-4 py-2">
                  <span>{counts[r.key] === 1 ? r.one : r.many}</span>
                  <span className="font-semibold tabular-nums">{counts[r.key]}</span>
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="mt-2 text-muted">The counts didn&apos;t load.</p>
        )}
        <p className="mt-4 text-sm text-muted">
          Demo rows come from the seed file and are marked as demo in the database. Settings, real accounts, real orders (and their
          payments) and the activity log are never touched.
        </p>
      </section>

      <section aria-labelledby="demo-clear" className="rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="demo-clear" className="text-lg font-semibold">
          Clear demo data
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Deletes the demo orders with their lines and ledger entries, the demo customers and their credit accounts, and the demo dishes and categories.</li>
          <li>
            Ledger entries recorded on a demo order or for a demo customer are deleted too, even if a staff member recorded them (for
            example while practising), so more entries can be deleted than the count shows.
          </li>
          <li>A demo dish that a real order used is kept (with its category), so old receipts still add up.</li>
          <li>Do this once, before the canteen starts taking real orders. It can&apos;t be undone.</li>
        </ul>
        {state.status === "success" && state.message && (
          <Notice tone="success" className="mt-4">
            {state.message}
          </Notice>
        )}
        {state.status === "error" && state.message && !state.fieldErrors && (
          <Notice tone="error" className="mt-4">
            {state.message}
          </Notice>
        )}
        <form action={formAction} className="mt-4" aria-label="Clear demo data">
          <TextField
            name="confirm"
            label={`Type ${CLEAR_DEMO_WORD} to confirm`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            error={state.fieldErrors?.confirm}
          />
          <SubmitButton variant="danger" pendingLabel="Clearing…" className="mt-4 w-full sm:w-auto" disabled={typed.trim() !== CLEAR_DEMO_WORD}>
            Clear demo data
          </SubmitButton>
        </form>
      </section>
    </div>
  );
}
