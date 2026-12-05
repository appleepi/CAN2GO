/**
 * Money is computed in SQL as numeric(10,2) (plan §8.3); the browser only
 * formats. Postgres numerics arrive as strings, so this takes strings too.
 */

const PESO = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "1234.5" -> "₱1,234.50"; -10 -> "-₱10.00". */
export function formatPeso(amount: string | number): string {
  const value = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(value)) throw new Error(`Not an amount: ${amount}`);
  return PESO.format(value);
}
