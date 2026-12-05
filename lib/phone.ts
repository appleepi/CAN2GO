/**
 * Philippine mobile numbers (§5.1). Stored as +639XXXXXXXXX; shown as
 * "0917 000 0001". Mirrors public.normalize_ph_mobile() in the database; both
 * are tested against lib/phone.cases.ts.
 */

/** "+639170000001" for any accepted spelling, or null when it isn't a PH mobile. */
export function normalizePhMobile(input: string): string | null {
  if (!/^[0-9 +().-]*$/.test(input)) return null;
  // A "+" is only allowed as the very first character.
  if (input.trim().slice(1).includes("+")) return null;
  const digits = input.replace(/[^0-9]/g, "");
  if (/^09[0-9]{9}$/.test(digits)) return `+63${digits.slice(1)}`;
  if (/^9[0-9]{9}$/.test(digits)) return `+63${digits}`;
  if (/^639[0-9]{9}$/.test(digits)) return `+${digits}`;
  return null;
}

/** "+639170000001" -> "0917 000 0001". Anything else is returned unchanged. */
export function formatPhMobile(stored: string | null | undefined): string {
  if (!stored) return "";
  const match = /^\+63(9[0-9]{2})([0-9]{3})([0-9]{4})$/.exec(stored);
  if (!match) return stored;
  return `0${match[1]} ${match[2]} ${match[3]}`;
}
