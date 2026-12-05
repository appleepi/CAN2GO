/**
 * The credit fixtures must be what SQL would return (§8.3), so the gallery
 * never shows impossible figures: the ledger totals are the sums of the
 * non-voided entries, and Ana's balance is charges − payments (voided left out).
 */
import { describe, expect, it } from "vitest";
import { FIXTURE_CREDIT_HISTORY, FIXTURE_CREDIT_SUMMARY, FIXTURE_LEDGER, FIXTURE_LEDGER_TOTALS } from "./credit";

const cents = (v: string) => Math.round(Number(v) * 100);

describe("credit fixtures agree with the §8.3 formulas", () => {
  it("ledger totals = Σ non-voided entries per kind and method", () => {
    const sums = new Map<string, { entries: number; total: number }>();
    for (const e of FIXTURE_LEDGER.filter((x) => !x.voidedAt)) {
      const key = `${e.kind}/${e.method}`;
      const s = sums.get(key) ?? { entries: 0, total: 0 };
      sums.set(key, { entries: s.entries + 1, total: s.total + cents(e.amount) });
    }
    const fixture = new Map(FIXTURE_LEDGER_TOTALS.map((t) => [`${t.kind}/${t.method}`, { entries: t.entries, total: cents(t.total) }]));
    expect(fixture).toEqual(sums);
  });

  it("Ana: balance = charges − payments (voided left out); available = max(0, limit − max(balance, 0) − reserved) (D-99)", () => {
    const s = FIXTURE_CREDIT_SUMMARY;
    const balance = FIXTURE_CREDIT_HISTORY.filter((e) => !e.voidedAt).reduce(
      (sum, e) => sum + (e.kind === "credit_payment" ? -cents(e.amount) : cents(e.amount)),
      0,
    );
    expect(balance).toBe(cents(s.balance));
    expect(cents(s.available)).toBe(Math.max(0, cents(s.limit) - Math.max(cents(s.balance), 0) - cents(s.reserved)));
  });
});
