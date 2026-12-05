/**
 * Shared test cases for Philippine mobile numbers. Used by the unit test
 * (lib/phone.ts) and the DB test (public.normalize_ph_mobile), so the app and
 * the database always agree on what a valid number is. DEMO numbers only.
 */
export const PH_MOBILE_CASES: ReadonlyArray<readonly [input: string, expected: string | null]> = [
  ["09170000001", "+639170000001"],
  ["0917 000 0001", "+639170000001"],
  ["0917-000-0001", "+639170000001"],
  ["(0917) 000.0001", "+639170000001"],
  ["9170000001", "+639170000001"],
  ["639170000001", "+639170000001"],
  ["+639170000001", "+639170000001"],
  ["+63 917 000 0001", "+639170000001"],
  [" 0917 000 0001 ", "+639170000001"],
  [" +63 917 000 0001", "+639170000001"],
  // not valid
  ["", null],
  ["0917000000", null], // one digit short
  ["091700000012", null], // one digit long
  ["08170000001", null], // not a mobile prefix
  ["+1 917 000 0001", null],
  ["0917 000 000a", null],
  ["63+9170000001", null], // "+" in the middle
  ["+63917000000+1", null],
];
